/**
 * Trip members & roles (owner / editor / viewer), backed by
 * public.youbetrippin_trip_members — see supabase/members.sql.
 *
 * GRACEFUL DEGRADATION is the contract: until that SQL is applied in
 * the main Supabase project, every read returns
 * `{ available: false, members: [], myRole: null }` and the UI shows a
 * "members not set up yet" note. Passcode access is never affected.
 *
 * Invites are by email with user_id NULL (pending); when that person
 * signs in with an account, claimPendingMemberships() links the rows
 * to their auth user via the claim RPC in members.sql.
 *
 * Honest limit: roles are recorded and shown, but trip rows are still
 * anon-writable behind the passcode soft gate (see schema.sql), so a
 * "viewer" role does not yet hard-block editing. Locking trips down
 * per-role is a later, deliberate step — it must not lock out the
 * passcode group.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { AccountUser } from "./auth";

export type TripRole = "owner" | "editor" | "viewer";
export const TRIP_ROLES: TripRole[] = ["owner", "editor", "viewer"];

export interface TripMember {
  id: string;
  tripSlug: string;
  userId: string | null;
  email: string;
  role: TripRole;
  /** True while invited-but-not-yet-claimed (user_id is null). */
  pending: boolean;
}

export interface MembersResult {
  /** False when the table/RPCs are not set up yet (or unconfigured). */
  available: boolean;
  members: TripMember[];
  myRole: TripRole | null;
}

const UNAVAILABLE: MembersResult = { available: false, members: [], myRole: null };

export function isTripRole(value: unknown): value is TripRole {
  return value === "owner" || value === "editor" || value === "viewer";
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isPlausibleEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

/** Only owners manage the member list. */
export function canManageMembers(role: TripRole | null): boolean {
  return role === "owner";
}

export function normalizeMember(row: Record<string, unknown>): TripMember | null {
  if (typeof row["id"] !== "string" || typeof row["email"] !== "string") return null;
  if (!isTripRole(row["role"])) return null;
  const userId = typeof row["user_id"] === "string" ? row["user_id"] : null;
  return {
    id: row["id"],
    tripSlug: String(row["trip_slug"] ?? ""),
    userId,
    email: normalizeEmail(row["email"]),
    role: row["role"],
    pending: userId === null,
  };
}

/** My role among a member list (matched by user id, then email). */
export function myRoleIn(
  members: TripMember[],
  user: AccountUser | null,
): TripRole | null {
  if (!user) return null;
  const mine =
    members.find((m) => m.userId === user.id) ??
    members.find((m) => m.email === normalizeEmail(user.email));
  return mine?.role ?? null;
}

/**
 * Members visible to the caller. RLS: you see your own rows; a trip
 * owner sees every row for their trip. Never throws.
 */
export async function fetchTripMembers(
  tripSlug: string,
  user: AccountUser | null,
  client: SupabaseClient | null = supabase,
): Promise<MembersResult> {
  if (!client) return UNAVAILABLE;
  try {
    const { data, error } = await client
      .from("youbetrippin_trip_members")
      .select("id, trip_slug, user_id, email, role")
      .eq("trip_slug", tripSlug)
      .order("created_at", { ascending: true });
    if (error || !data) return UNAVAILABLE;
    const members = (data as Record<string, unknown>[])
      .map(normalizeMember)
      .filter((m): m is TripMember => m !== null);
    return { available: true, members, myRole: myRoleIn(members, user) };
  } catch {
    return UNAVAILABLE;
  }
}

/**
 * Link pending invites for my email to my account. Returns how many
 * were claimed; 0 when unavailable — never throws, so it is safe to
 * call on every sign-in.
 */
export async function claimPendingMemberships(
  client: SupabaseClient | null = supabase,
): Promise<number> {
  if (!client) return 0;
  try {
    const { data, error } = await client.rpc("youbetrippin_claim_memberships");
    if (error) return 0;
    return typeof data === "number" ? data : 0;
  } catch {
    return 0;
  }
}

/**
 * Become owner of a trip that has NO members yet (bootstrap for
 * existing trips like Fortlandia). The RPC refuses when any member
 * row already exists. Returns false when unavailable/refused.
 */
export async function claimTripOwnership(
  tripSlug: string,
  client: SupabaseClient | null = supabase,
): Promise<boolean> {
  if (!client) return false;
  try {
    const { data, error } = await client.rpc("youbetrippin_claim_trip_ownership", {
      p_trip_slug: tripSlug,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

function requireClient(client: SupabaseClient | null): SupabaseClient {
  if (!client) throw new Error("Accounts are not connected yet.");
  return client;
}

/** Owner invites by email (pending until that person signs in). */
export async function inviteMember(
  tripSlug: string,
  email: string,
  role: TripRole,
  invitedBy: AccountUser,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const clean = normalizeEmail(email);
  if (!isPlausibleEmail(clean)) throw new Error("Enter a valid email address.");
  const { error } = await requireClient(client)
    .from("youbetrippin_trip_members")
    .insert({
      trip_slug: tripSlug,
      user_id: null,
      email: clean,
      role,
      invited_by: invitedBy.id,
    });
  if (error) {
    if (error.code === "23505") {
      throw new Error(`${clean} is already on this trip's member list.`);
    }
    throw new Error(error.message);
  }
}

export async function updateMemberRole(
  memberId: string,
  role: TripRole,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const { data, error } = await requireClient(client)
    .from("youbetrippin_trip_members")
    .update({ role })
    .eq("id", memberId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("That member is no longer on the list — reload.");
}

export async function removeMember(
  memberId: string,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const { data, error } = await requireClient(client)
    .from("youbetrippin_trip_members")
    .delete()
    .eq("id", memberId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("That member was already removed.");
}
