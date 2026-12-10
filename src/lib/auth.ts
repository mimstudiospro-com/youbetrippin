/**
 * OPTIONAL real accounts, on the same main Supabase project as
 * mimstudiospro.com (freqksgnswajwhfbubec — the env already wired in
 * lib/supabase.ts). Email/password + Google OAuth.
 *
 * The shared passcode remains the primary gate and always works:
 * accounts only add identity for trip membership/roles
 * (lib/members.ts). Nothing here can lock a passcode user out — every
 * function degrades to "not signed in" when Supabase is unconfigured
 * or the account feature errors.
 */
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export interface AccountUser {
  id: string;
  email: string;
}

export function toAccountUser(user: User | null | undefined): AccountUser | null {
  if (!user) return null;
  return { id: user.id, email: (user.email ?? "").toLowerCase() };
}

/** Where Google OAuth should land: this site's root (hash routing). */
export function oauthRedirectUrl(
  loc: { origin: string; pathname: string } | undefined =
    typeof window !== "undefined" ? window.location : undefined,
): string | undefined {
  if (!loc) return undefined;
  return `${loc.origin}${loc.pathname}`;
}

export async function getAccountUser(
  client: SupabaseClient | null = supabase,
): Promise<AccountUser | null> {
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return toAccountUser(data.session?.user);
  } catch {
    return null;
  }
}

/** Subscribe to account sign-in/out. Returns an unsubscribe function. */
export function onAccountChange(
  callback: (user: AccountUser | null) => void,
  client: SupabaseClient | null = supabase,
): () => void {
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    callback(toAccountUser(session?.user));
  });
  return () => data.subscription.unsubscribe();
}

function requireClient(client: SupabaseClient | null): SupabaseClient {
  if (!client) {
    throw new Error("Accounts are not connected yet — the site setup is not finished.");
  }
  return client;
}

export async function signInWithPassword(
  email: string,
  password: string,
  client: SupabaseClient | null = supabase,
): Promise<AccountUser> {
  const { data, error } = await requireClient(client).auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(error.message);
  const user = toAccountUser(data.user);
  if (!user) throw new Error("Sign-in did not return an account — try again.");
  return user;
}

/**
 * Create an account. Depending on the main project's Auth settings the
 * user may need to confirm via email before a session exists; the
 * return value says which happened instead of pretending.
 */
export async function signUpWithPassword(
  email: string,
  password: string,
  client: SupabaseClient | null = supabase,
): Promise<{ user: AccountUser | null; needsEmailConfirmation: boolean }> {
  const { data, error } = await requireClient(client).auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { emailRedirectTo: oauthRedirectUrl() },
  });
  if (error) throw new Error(error.message);
  return {
    user: toAccountUser(data.user),
    needsEmailConfirmation: !data.session,
  };
}

/** Redirects to Google; returns only on immediate error. */
export async function signInWithGoogle(
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const { error } = await requireClient(client).auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: oauthRedirectUrl() },
  });
  if (error) throw new Error(error.message);
}

export async function signOutAccount(
  client: SupabaseClient | null = supabase,
): Promise<void> {
  if (!client) return;
  await client.auth.signOut().catch(() => {
    // Best-effort: the passcode lock is handled by the caller either way.
  });
}
