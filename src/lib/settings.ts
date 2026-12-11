import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { sha256Hex } from "./passcode";

/**
 * Site settings, stored in public.youbetrippin_settings as
 * key/value rows:
 *   passcode_hash — SHA-256 hex of the shared passcode (never the
 *     passcode itself)
 *   admins        — JSON array of admin names, e.g. ["Hiram"]
 *
 * The passcode hash is readable by anyone who can query the table —
 * that is the honest limit of a client-side passcode gate (see
 * passcode.ts). A short or guessable passcode can be brute-forced
 * offline from the hash, so pick a strong one.
 */

export const PASSCODE_HASH_KEY = "passcode_hash";
export const ADMINS_KEY = "admins";

/**
 * The stored passcode hash, or null ONLY when no passcode is set yet
 * (first run). A failed fetch (offline, table missing, unreadable
 * value) THROWS — it must never look like "no passcode set", or the
 * sign-in page would offer first-run setup and let anyone replace
 * the group's passcode.
 */
export async function fetchPasscodeHash(
  client: SupabaseClient | null = supabase,
): Promise<string | null> {
  if (!client) return null;
  const { data, error } = await client
    .from("youbetrippin_settings")
    .select("value")
    .eq("key", PASSCODE_HASH_KEY)
    .maybeSingle();
  if (error) {
    throw new Error(
      "Couldn't reach the trip data to check the passcode — check your connection and try again.",
    );
  }
  if (!data) return null;
  const value = (data as { value?: unknown }).value;
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value.trim())) {
    throw new Error(
      "The stored passcode setting is unreadable — an admin needs to reset it.",
    );
  }
  return value.trim().toLowerCase();
}

/** The admins list, or ["Hiram"] when the row is missing (the
 * default — Hiram is the admin who set the site up). A failed fetch
 * THROWS: silently defaulting would let the next save overwrite the
 * real admins list with just ["Hiram", …]. */
export async function fetchAdmins(
  client: SupabaseClient | null = supabase,
): Promise<string[]> {
  if (!client) return ["Hiram"];
  const { data, error } = await client
    .from("youbetrippin_settings")
    .select("value")
    .eq("key", ADMINS_KEY)
    .maybeSingle();
  if (error) {
    throw new Error("Couldn't load the admins list — check your connection and try again.");
  }
  if (!data) return ["Hiram"];
  const value = (data as { value?: unknown }).value;
  if (typeof value !== "string") return ["Hiram"];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      const names = parsed
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.trim())
        .filter((n) => n.length > 0);
      return names.length > 0 ? names : ["Hiram"];
    }
  } catch {
    // Not JSON — fall through to the default.
  }
  return ["Hiram"];
}

/** Write one settings row (upsert). Throws with a readable message. */
async function setSetting(key: string, value: string): Promise<void> {
  if (!supabase) {
    throw new Error("Settings are not connected yet — the site setup is not finished.");
  }
  const { error } = await supabase
    .from("youbetrippin_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/**
 * Set the shared passcode (admin setup or change). Only the SHA-256
 * hash is stored — the plain passcode never leaves this function.
 */
export async function setPasscode(code: string): Promise<void> {
  const trimmed = code.trim();
  if (!trimmed) throw new Error("Enter a passcode first.");
  await setSetting(PASSCODE_HASH_KEY, await sha256Hex(trimmed));
}

/** Replace the admins list. At least one admin must remain. */
export async function setAdmins(names: string[]): Promise<void> {
  const clean = names.map((n) => n.trim()).filter((n) => n.length > 0);
  if (clean.length === 0) {
    throw new Error("Keep at least one admin.");
  }
  await setSetting(ADMINS_KEY, JSON.stringify(clean));
}

/** True when the entered code matches the stored hash. Throws when
 * the stored hash cannot be fetched, so "offline" is never reported
 * as "wrong passcode". */
export async function checkPasscode(
  code: string,
  client: SupabaseClient | null = supabase,
): Promise<boolean> {
  const stored = await fetchPasscodeHash(client);
  if (!stored) return false;
  const entered = await sha256Hex(code.trim());
  return entered === stored;
}
