import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sharedAuthStorage } from "../integrations/supabase/sharedCookieStorage";

/** Strip whitespace and one pair of surrounding quotes (a value copied
 * from a .env file with its quotes baked in broke a live site before). */
function cleanEnv(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ? trimmed.slice(1, -1).trim()
    : trimmed;
}

/**
 * Validate the env pair. A malformed URL, a placeholder key, or a
 * secret key pasted by mistake must degrade to "not connected",
 * never throw at module load and white-screen the planner.
 */
export function parseSupabaseEnv(
  rawUrl: string | undefined,
  rawKey: string | undefined,
): { url: string; key: string } | null {
  const url = cleanEnv(rawUrl);
  const key = cleanEnv(rawKey);
  if (!url || !key) return null;
  if (/your[_-]?key|placeholder|example/i.test(key)) return null;
  if (key.startsWith("sb_secret_")) return null;
  try {
    const parsed = new URL(url);
    const local =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) {
      return null;
    }
    return { url: parsed.origin, key };
  } catch {
    return null;
  }
}

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
// The raw check first lets the bundler drop the Supabase client
// entirely from builds made without the env vars.
const env = rawUrl && rawKey ? parseSupabaseEnv(rawUrl, rawKey) : null;


/**
 * Null when unconfigured — the app must not crash, it just shows the
 * setup state (no trips, no passcode) with a clear message.
 *
 * Sign-in is primarily a shared passcode checked client-side against
 * a SHA-256 hash in youbetrippin_settings. OPTIONAL real accounts
 * (email/password + Google, same main Supabase project as
 * mimstudiospro.com) layer on top for trip membership/roles — see
 * lib/auth.ts and lib/members.ts. The passcode always keeps working;
 * nobody is locked out for not having an account. The publishable
 * (anon) key ships in the client bundle by design.
 */
function createSupabase(): SupabaseClient | null {
  if (!env) return null;
  try {
    return createClient(env.url, env.key, {
      auth: {
        persistSession: true,
        detectSessionInUrl: true,
        flowType: "pkce",
        autoRefreshToken: true,
        // Shared SSO: on *.mimstudiospro.com the session lives in a
        // Domain=.mimstudiospro.com cookie (byte-identical adapter
        // from mimstudiospro.com/lang/terp — see mim-forge
        // references/sso-architecture.md), so signing in on the main
        // site carries over here and vice versa. Off production hosts
        // it falls back to the preview/local storage. This site uses
        // the shared main project, so it may join; own-project sites
        // (CongHub etc.) must never import this adapter.
        storage: sharedAuthStorage(),
      },
    });
  } catch {
    return null;
  }
}

export const supabase: SupabaseClient | null = createSupabase();

/** True only when a usable client was actually created. */
export const supabaseConfigured = supabase !== null;
