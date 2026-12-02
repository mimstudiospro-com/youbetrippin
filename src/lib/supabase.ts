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
 * No auth is used here: sign-in is a shared passcode checked
 * client-side against a SHA-256 hash stored in the
 * youbetrippin_settings table. The publishable (anon) key is the
 * only credential and it ships in the client bundle by design.
 */
export const supabase: SupabaseClient | null =
  supabaseConfigured && url && key ? createClient(url, key) : null;
