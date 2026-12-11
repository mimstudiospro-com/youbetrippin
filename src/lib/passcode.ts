/**
 * Shared passcode sign-in.
 *
 * The passcode is NEVER stored in plain text anywhere: the settings
 * table holds only its SHA-256 hex hash (key `passcode_hash`), and
 * sign-in hashes what the user typed and compares hashes. The unlock
 * itself lives only in sessionStorage, so it ends when the tab
 * closes.
 *
 * Honest limit: this is a soft gate for a friends trip site. The
 * hash is readable by anyone who can query the settings table, and a
 * short or guessable passcode can be brute-forced offline. It keeps
 * casual visitors out; it is not real security.
 */

/** sessionStorage key holding "1" while the passcode unlock lasts. */
export const PASSCODE_SESSION_KEY = "youbetrippin-unlocked";

/** SHA-256 hex of the UTF-8 passcode. Uses Web Crypto in the
 * browser; Node's crypto in tests (same global in Node 19+). */
export async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("SHA-256 is not available in this browser");
  }
  const data = new TextEncoder().encode(text);
  const digest = await subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** True when this tab is currently unlocked. */
export function isUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(PASSCODE_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

/** sessionStorage key recording HOW this tab unlocked, so an account
 * session expiring only re-locks tabs the account unlocked — a tab
 * unlocked with the passcode stays unlocked. */
export const PASSCODE_SOURCE_KEY = "youbetrippin-unlocked-via";
export type UnlockSource = "passcode" | "account";

/** Mark this tab unlocked (after a successful passcode check, or an
 * account sign-in). A passcode unlock is never downgraded to an
 * account unlock. */
export function markUnlocked(source: UnlockSource = "passcode"): void {
  try {
    window.sessionStorage.setItem(PASSCODE_SESSION_KEY, "1");
    const existing = window.sessionStorage.getItem(PASSCODE_SOURCE_KEY);
    if (source === "passcode" || existing !== "passcode") {
      window.sessionStorage.setItem(PASSCODE_SOURCE_KEY, source);
    }
  } catch {
    // Storage unavailable — the unlock just won't survive a reload.
  }
}

/** How this tab unlocked, or null when locked / unknown (tabs unlocked
 * before the source was recorded count as passcode, the safe default
 * that never locks anyone out). */
export function unlockSource(): UnlockSource | null {
  try {
    if (!isUnlocked()) return null;
    return window.sessionStorage.getItem(PASSCODE_SOURCE_KEY) === "account"
      ? "account"
      : "passcode";
  } catch {
    return null;
  }
}

/** Lock this tab again. */
export function markLocked(): void {
  try {
    window.sessionStorage.removeItem(PASSCODE_SESSION_KEY);
    window.sessionStorage.removeItem(PASSCODE_SOURCE_KEY);
  } catch {
    // Nothing to do.
  }
}

/** A passcode is usable when it is not empty after trimming. */
export function isUsablePasscode(code: string): boolean {
  return code.trim().length > 0;
}
