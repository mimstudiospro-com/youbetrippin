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

/**
 * Helpful copy for the common failure: the main mimstudiospro.com
 * account may be Google-only (no password ever set), so the
 * email/password form can never succeed for it. Say so and point at
 * Google (first on the sign-in panel) / forgot-password instead of
 * the bare "Invalid login credentials".
 */
export function passwordSignInErrorMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return (
      "That email and password didn't work. If you usually sign in " +
      "with Google, your account may not have a password — use " +
      "\"Continue with Google\" above, or \"Forgot password?\" " +
      "below to set one."
    );
  }
  return message;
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
  if (error) throw new Error(passwordSignInErrorMessage(error.message));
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

/**
 * Forgot password: email a reset link that returns to this site's
 * root (same allowlisted redirect target as Google OAuth). Works
 * for Google-only accounts too — the link lets them set a password.
 * Supabase deliberately does not reveal whether the email exists.
 */
export async function requestPasswordReset(
  email: string,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const { error } = await requireClient(client).auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo: oauthRedirectUrl() },
  );
  if (error) throw new Error(error.message);
}

/** Set a new password on the current (recovery) session. */
export async function updatePassword(
  password: string,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const { error } = await requireClient(client).auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

/**
 * Password-recovery landing. The reset link returns to the site
 * root, where no sign-in form is mounted, and the PASSWORD_RECOVERY
 * event can fire before any component subscribes — so capture it at
 * module load and replay it to late subscribers (App routes to
 * #/signin, AccountSignIn shows the set-new-password form).
 */
let recoveryPending = false;
const recoveryListeners = new Set<() => void>();
if (supabase) {
  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      recoveryPending = true;
      recoveryListeners.forEach((listener) => listener());
    }
  });
}

export function isPasswordRecoveryPending(): boolean {
  return recoveryPending;
}

export function clearPasswordRecovery(): void {
  recoveryPending = false;
}

/** Subscribe to password recovery; replays immediately if it already fired. */
export function onPasswordRecovery(
  callback: () => void,
  client: SupabaseClient | null = supabase,
): () => void {
  if (client && client !== supabase) {
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") callback();
    });
    return () => data.subscription.unsubscribe();
  }
  if (recoveryPending) callback();
  recoveryListeners.add(callback);
  return () => {
    recoveryListeners.delete(callback);
  };
}
