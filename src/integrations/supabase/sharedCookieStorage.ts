// Shared cookie auth storage for seamless SSO across mimstudiospro.com
// and its subdomains. Keep this file identical in every participating
// repo (mimstudiospro.com, terp, lang). See mim-forge
// references/sso-architecture.md for the design and rollout rules.
//
// Why: all participating sites use the same Supabase project, so the
// session storage key is the same everywhere. localStorage is per-origin,
// so a login on one subdomain was invisible on the others. A cookie scoped
// to Domain=.mimstudiospro.com is sent to / readable from every subdomain,
// which makes one login work everywhere with no redirect dance.
//
// This is client auth only: the cookie is necessarily JS-readable (not
// HttpOnly), exactly like the localStorage session it replaces. It widens
// trust: any *.mimstudiospro.com origin can read the session, so only put
// sites you fully control on subdomains, and never join a site with its
// own Supabase project / accounts (e.g. CongHub) to this adapter.

import { brokeredPreviewStorage, type PreviewAuthStorage } from './previewAuthStorage';

const COOKIE_DOMAIN = '.mimstudiospro.com';
const COOKIE_MAX_AGE_SECONDS = 34_560_000; // 400 days, the browser cap
// Browsers cap a cookie (name + value) around 4096 bytes. 3180 chars of
// value leaves room for the longest storage key plus chunk suffix.
const CHUNK_SIZE = 3180;
// Blind stale-chunk cleanup scans at most this many chunk slots; chunk
// cookies actually present beyond it are still removed by name.
const MAX_CHUNK_SCAN = 8;
const ENCODING_PREFIX = 'base64-';

function isProductionHost(hostname: string): boolean {
  return hostname === 'mimstudiospro.com' || hostname.endsWith('.mimstudiospro.com');
}

/** UTF-8 -> `base64-` + base64url (no padding), cookie-safe alphabet. */
function encodeValue(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const STEP = 0x8000;
  for (let i = 0; i < bytes.length; i += STEP) {
    binary += String.fromCharCode(...bytes.subarray(i, i + STEP));
  }
  const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return ENCODING_PREFIX + base64url;
}

/** Inverse of encodeValue; null when the cookie is corrupt or foreign. */
function decodeValue(encoded: string): string | null {
  if (!encoded.startsWith(ENCODING_PREFIX)) return null;
  const base64url = encoded.slice(ENCODING_PREFIX.length);
  if (!/^[A-Za-z0-9_-]*$/.test(base64url)) return null;
  try {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function readCookies(): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    // First occurrence wins, matching how duplicate names resolve.
    if (name && !cookies.has(name)) cookies.set(name, part.slice(eq + 1).trim());
  }
  return cookies;
}

function writeCookie(name: string, value: string): void {
  document.cookie =
    `${name}=${value}; Domain=${COOKIE_DOMAIN}; Path=/; ` +
    `Max-Age=${COOKIE_MAX_AGE_SECONDS}; Secure; SameSite=Lax`;
}

function deleteHostOnlyCookie(name: string): void {
  document.cookie = `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
}

function deleteCookie(name: string): void {
  // Domain-scoped (ours) plus host-only (any same-name cookie that could
  // shadow ours on this host); the browser treats them as distinct.
  document.cookie =
    `${name}=; Domain=${COOKIE_DOMAIN}; Path=/; Max-Age=0; Secure; SameSite=Lax`;
  deleteHostOnlyCookie(name);
}

/**
 * Delete the bare cookie and/or chunk cookies for `key` that are not part
 * of the current value. `keepChunks` is how many leading chunks
 * (<key>.0 ... <key>.<keepChunks-1>) belong to the current value;
 * keepChunks === 0 means the value lives in the bare <key> cookie (or is
 * being removed entirely when `keepBare` is false).
 */
function clearStaleCookies(key: string, keepChunks: number, keepBare: boolean): void {
  if (!keepBare) deleteCookie(key);
  const chunkPrefix = `${key}.`;
  for (const name of readCookies().keys()) {
    if (!name.startsWith(chunkPrefix)) continue;
    const suffix = name.slice(chunkPrefix.length);
    if (/^\d+$/.test(suffix) && Number(suffix) >= keepChunks) deleteCookie(name);
  }
  for (let i = keepChunks; i < MAX_CHUNK_SCAN; i++) deleteCookie(`${key}.${i}`);
}

function readCookieValue(key: string): string | null {
  const cookies = readCookies();
  if (cookies.has(`${key}.0`)) {
    let encoded = '';
    for (let i = 0; ; i++) {
      const chunk = cookies.get(`${key}.${i}`);
      if (chunk === undefined) break;
      encoded += chunk;
    }
    return decodeValue(encoded);
  }
  const bare = cookies.get(key);
  return bare === undefined ? null : decodeValue(bare);
}

function writeCookieValue(key: string, value: string): void {
  const encoded = encodeValue(value);
  if (encoded.length <= CHUNK_SIZE) {
    writeCookie(key, encoded);
    deleteHostOnlyCookie(key); // a host-only twin would shadow ours here
    clearStaleCookies(key, 0, true);
    return;
  }
  const chunks = Math.ceil(encoded.length / CHUNK_SIZE);
  for (let i = 0; i < chunks; i++) {
    writeCookie(`${key}.${i}`, encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
    deleteHostOnlyCookie(`${key}.${i}`);
  }
  clearStaleCookies(key, chunks, false);
}

function readLegacyLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // blocked storage: nothing to migrate
  }
}

function removeLegacyLocal(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Blocked storage holds no copy we can clear; the cookie is authoritative.
  }
}

const sharedCookieStorage: PreviewAuthStorage = {
  getItem: (key) => {
    const fromCookie = readCookieValue(key);
    if (fromCookie !== null) {
      // Cookie is authoritative; drop any legacy local copy so it cannot
      // resurrect this session after a sign-out on another subdomain.
      removeLegacyLocal(key);
      return fromCookie;
    }
    // One-time migration: a session saved by the old per-origin
    // localStorage adapter is promoted into the shared cookie, then the
    // local copy is deleted so sign-out on another subdomain cannot be
    // undone by this origin resurrecting it later. The local copy is only
    // deleted once the cookie read-back proves the write landed.
    const legacy = readLegacyLocal(key);
    if (legacy === null) return null;
    writeCookieValue(key, legacy);
    if (readCookieValue(key) === legacy) removeLegacyLocal(key);
    return legacy;
  },
  setItem: (key, value) => {
    writeCookieValue(key, value);
    removeLegacyLocal(key);
  },
  removeItem: (key) => {
    clearStaleCookies(key, 0, false);
    removeLegacyLocal(key);
  },
};

/**
 * Auth storage for the Supabase client. Production hosts
 * (mimstudiospro.com and subdomains) share the session via a
 * domain-scoped cookie; everywhere else (Lovable preview, localhost)
 * the brokered preview storage keeps its existing behavior. Undefined
 * during SSR, so Supabase keeps the session in memory server-side.
 */
export function sharedAuthStorage(): PreviewAuthStorage | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  if (!isProductionHost(window.location.hostname)) return brokeredPreviewStorage();
  return sharedCookieStorage;
}
