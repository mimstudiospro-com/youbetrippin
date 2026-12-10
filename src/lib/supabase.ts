import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** True only when both env vars are set. */
export const supabaseConfigured = Boolean(url && key);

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
export const supabase: SupabaseClient | null =
  supabaseConfigured && url && key
    ? createClient(url, key, {
        auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" },
      })
    : null;
