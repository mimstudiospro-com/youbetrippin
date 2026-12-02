import { supabase, supabaseConfigured } from "./supabase";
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

/** The stored passcode hash, or null when no passcode is set yet
 * (first run) or when the table does not exist yet. */
export async function fetchPasscodeHash(): Promise<string | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from("youbetrippin_settings")
    .select("value")
    .eq("key", PASSCODE_HASH_KEY)
    .maybeSingle();
  if (error || !data) return null;
  const value = (data as { value?: unknown }).value;
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** The admins list, or ["Hiram"] when the row is missing (the
 * default — Hiram is the admin who set the site up). */
export async function fetchAdmins(): Promise<string[]> {
  if (!supabaseConfigured || !supabase) return ["Hiram"];
  const { data, error } = await supabase
    .from("youbetrippin_settings")
    .select("value")
    .eq("key", ADMINS_KEY)
    .maybeSingle();
  if (error || !data) return ["Hiram"];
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
  if (!supabaseConfigured || !supabase) {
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

/** True when the entered code matches the stored hash. */
export async function checkPasscode(code: string): Promise<boolean> {
  const stored = await fetchPasscodeHash();
  if (!stored) return false;
  const entered = await sha256Hex(code.trim());
  return entered === stored;
}
