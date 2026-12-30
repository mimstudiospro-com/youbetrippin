import { useCallback, useEffect, useState } from "react";
import {
  clearPasswordRecovery,
  getAccountUser,
  onAccountChange,
  onPasswordRecovery,
  requestPasswordReset,
  signInWithGoogle,
  signInWithPassword,
  signOutAccount,
  signUpWithPassword,
  updatePassword,
} from "../lib/auth";
import type { AccountUser } from "../lib/auth";
import {
  TRIP_ROLES,
  canManageMembers,
  claimPendingMemberships,
  claimTripOwnership,
  fetchTripMembers,
  inviteMember,
  removeMember,
  updateMemberRole,
} from "../lib/members";
import type { MembersResult, TripRole } from "../lib/members";
import { markUnlocked } from "../lib/passcode";
import { supabaseConfigured } from "../lib/supabase";

const inputClass =
  "min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent";
const smallBtn =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-panel px-3 py-1.5 text-center text-xs font-bold hover:border-accent disabled:opacity-50";

/** Current optional-account user, kept live via auth state changes. */
export function useAccountUser(): AccountUser | null {
  const [user, setUser] = useState<AccountUser | null>(null);
  useEffect(() => {
    let cancelled = false;
    // An auth event (sign-in/out, expiry) is newer than the initial
    // getSession snapshot; the stale snapshot must not resurrect a
    // signed-out account.
    let sawAuthEvent = false;
    const unsubscribe = onAccountChange((next) => {
      sawAuthEvent = true;
      if (!cancelled) setUser(next);
    });
    void getAccountUser().then((found) => {
      if (!cancelled && !sawAuthEvent) setUser(found);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);
  return user;
}

/**
 * Optional account sign-in (email/password + Google), shown alongside
 * the passcode — never instead of it. Signing in with an account also
 * unlocks this tab and claims any pending trip invites for the email.
 */
export function AccountSignIn({ onUnlock }: { onUnlock: () => void }) {
  const user = useAccountUser();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  // Arrived via a forgot-password email link: show the
  // set-new-password form (the recovery session is already signed
  // in, so this must take precedence over the signed-in view).
  useEffect(() => onPasswordRecovery(() => setRecovering(true)), []);

  async function afterSignIn() {
    markUnlocked("account");
    onUnlock();
    await claimPendingMemberships();
    window.location.hash = "#/trips";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        await signInWithPassword(email, password);
        await afterSignIn();
      } else {
        const result = await signUpWithPassword(email, password);
        if (result.needsEmailConfirmation) {
          setNotice(
            "Account created — check your email to confirm it, then sign in. The passcode above works either way.",
          );
          setMode("signin");
        } else {
          await afterSignIn();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your account email above first, then tap Forgot password.");
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setNotice(
        "If an account exists for that email, a reset link is on its " +
          "way — check your inbox. It also works if you signed up " +
          "with Google and never set a password. The passcode above " +
          "works either way.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetNewPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await updatePassword(newPassword);
      clearPasswordRecovery();
      setRecovering(false);
      setNewPassword("");
      await afterSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't set the new password.");
    } finally {
      setBusy(false);
    }
  }

  if (!supabaseConfigured) return null;

  return (
    <div className="mt-8 border-t border-line pt-6">
      <h2 className="text-lg font-extrabold">Optional: sign in with an account</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">
        The passcode above always works. An account (the same one as
        mimstudiospro.com) adds your name and role — owner, editor, or
        viewer — to trips you&apos;re invited to.
      </p>
      {recovering ? (
        <form
          onSubmit={(e) => void handleSetNewPassword(e)}
          className="mt-4 space-y-3"
        >
          <p className="text-sm font-semibold text-ink">
            Set a new password for your account.
          </p>
          <label className="block">
            <span className="text-sm font-bold">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={`${inputClass} mt-1`}
              placeholder="New account password"
            />
          </label>
          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !newPassword}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {busy ? "Working…" : "Set new password"}
          </button>
        </form>
      ) : user ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="min-w-0 break-all text-sm font-bold">
            Signed in as {user.email}
          </span>
          <button
            type="button"
            className={smallBtn}
            onClick={() => {
              markUnlocked("account");
              onUnlock();
              window.location.hash = "#/trips";
            }}
          >
            Continue to trips
          </button>
          <button
            type="button"
            className={smallBtn}
            onClick={() => void signOutAccount()}
          >
            Sign out of account
          </button>
        </div>
      ) : (
        <>
          {/* Google first: the shared mimstudiospro.com account is
              often Google-only (no password), so this is the path
              that works for most people — not buried under the
              email/password form. */}
          <button
            type="button"
            className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50"
            disabled={busy}
            onClick={() => {
              setError(null);
              setNotice(null);
              setBusy(true);
              void signInWithGoogle()
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error ? err.message : "Google sign-in failed.",
                  );
                })
                .finally(() => setBusy(false));
            }}
          >
            Continue with Google
          </button>
          <p className="mt-4 flex items-center gap-3 text-center text-xs font-bold uppercase tracking-wide text-ink-faint">
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
            or with email
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
          </p>
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
            <label className="block">
              <span className="text-sm font-bold">Email</span>
              <input
                type="email"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${inputClass} mt-1`}
                placeholder="you@example.com"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Password</span>
              <input
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} mt-1`}
                placeholder="Account password"
              />
            </label>
            {error && (
              <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-xl bg-accent-soft px-4 py-3 text-sm font-semibold text-accent-deep">
                {notice}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !email.trim() || !password}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-line bg-panel px-6 py-3 text-center text-base font-bold hover:border-accent disabled:opacity-50"
            >
              {busy
                ? "Working…"
                : mode === "signin"
                  ? "Sign in with account"
                  : "Create account"}
            </button>
          </form>
          {mode === "signin" && (
            <p className="mt-3 text-center text-sm text-ink-faint">
              <button
                type="button"
                className="font-bold text-accent disabled:opacity-50"
                disabled={busy}
                onClick={() => void handleForgotPassword()}
              >
                Forgot password?
              </button>
            </p>
          )}
          <p className="mt-3 text-center text-sm text-ink-faint">
            {mode === "signin" ? (
              <>
                No account yet?{" "}
                <button
                  type="button"
                  className="font-bold text-accent"
                  onClick={() => setMode("signup")}
                >
                  Create one
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  className="font-bold text-accent"
                  onClick={() => setMode("signin")}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Trip members & roles panel. Degrades to an explanatory note until
 * supabase/members.sql has been applied; passcode access never
 * depends on it.
 */
export function MembersPanel({ slug }: { slug: string }) {
  const user = useAccountUser();
  const [result, setResult] = useState<MembersResult | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<TripRole>("editor");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (user) await claimPendingMemberships();
    setResult(await fetchTripMembers(slug, user));
  }, [slug, user]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    void (async () => {
      if (user) await claimPendingMemberships();
      const found = await fetchTripMembers(slug, user);
      if (!cancelled) setResult(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, user]);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="no-print min-w-0 rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-lg font-extrabold tracking-tight">Trip members</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-soft">
        {!user ? (
          <p>
            You&apos;re in with the passcode — that always works.{" "}
            <a href="#/signin" className="font-bold text-accent">
              Sign in with an account
            </a>{" "}
            to see your role (owner / editor / viewer) on this trip.
          </p>
        ) : result === null ? (
          <p className="text-ink-faint">Loading members…</p>
        ) : !result.available ? (
          <p>
            Signed in as <strong className="break-all text-ink">{user.email}</strong>.
            Trip members aren&apos;t set up yet (the members table still
            needs its one-time SQL) — passcode access is unaffected.
          </p>
        ) : (
          <>
            <p>
              Signed in as <strong className="break-all text-ink">{user.email}</strong>
              {result.myRole ? (
                <>
                  {" "}· your role:{" "}
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep">
                    {result.myRole}
                  </span>
                </>
              ) : (
                " · no role on this trip yet"
              )}
            </p>
            {result.members.length > 0 && (
              <ul className="divide-y divide-line">
                {result.members.map((member) => (
                  <li
                    key={member.id}
                    className="flex flex-wrap items-center gap-2 py-2"
                  >
                    <span className="min-w-0 flex-1 break-all font-bold text-ink">{member.email}</span>
                    {member.pending && (
                      <span className="text-xs font-semibold text-ink-faint">
                        invited — pending sign-in
                      </span>
                    )}
                    {canManageMembers(result.myRole) ? (
                      <>
                        <select
                          aria-label={`Role for ${member.email}`}
                          value={member.role}
                          disabled={busy}
                          onChange={(e) =>
                            void run(() =>
                              updateMemberRole(member.id, e.target.value as TripRole),
                            )
                          }
                          className="min-w-0 rounded-xl border border-line bg-panel px-2 py-1 text-xs font-bold"
                        >
                          {TRIP_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          className={smallBtn}
                          onClick={() => void run(() => removeMember(member.id))}
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep">
                        {member.role}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {result.myRole === null && (
              <div>
                <button
                  type="button"
                  disabled={busy}
                  className={smallBtn}
                  onClick={() =>
                    void run(async () => {
                      const claimed = await claimTripOwnership(slug);
                      if (!claimed) {
                        throw new Error(
                          "This trip already has members — ask its owner to invite your email.",
                        );
                      }
                    })
                  }
                >
                  Claim ownership of this trip
                </button>
                <p className="mt-1 text-xs text-ink-faint">
                  Only works while the trip has no members yet (first owner
                  bootstrap). After that, the owner invites people by email.
                </p>
              </div>
            )}
            {canManageMembers(result.myRole) && (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await inviteMember(slug, inviteEmail, inviteRole, user);
                    setInviteEmail("");
                  });
                }}
              >
                <input
                  aria-label="Invite by email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite by email…"
                  className="min-w-0 flex-[1_1_13rem] rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
                />
                <select
                  aria-label="Invite role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as TripRole)}
                  className="min-w-0 rounded-xl border border-line bg-panel px-2 py-2 text-sm font-bold"
                >
                  {TRIP_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy || !inviteEmail.trim()}
                  className={smallBtn}
                >
                  Invite
                </button>
                <p className="w-full text-xs text-ink-faint">
                  They claim the invite automatically the first time they
                  sign in with an account using that email. The passcode
                  keeps working for everyone regardless of role.
                </p>
              </form>
            )}
          </>
        )}
        {error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
