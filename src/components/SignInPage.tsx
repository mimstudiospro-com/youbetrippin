import { useEffect, useState } from "react";
import { checkPasscode, fetchPasscodeHash, setPasscode } from "../lib/settings";
import { isUsablePasscode, markUnlocked } from "../lib/passcode";
import { supabaseConfigured } from "../lib/supabase";
import { AccountSignIn } from "./AccountPanels";

/**
 * Sign in with the shared passcode. First run — when no passcode is
 * set yet — shows the admin setup instead: the admin creates the
 * passcode for the group.
 */
export default function SignInPage({ onUnlock }: { onUnlock: () => void }) {
  const [mode, setMode] = useState<
    "loading" | "setup" | "signin" | "unconfigured" | "error"
  >("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!supabaseConfigured) {
      setMode("unconfigured");
      return;
    }
    setMode("loading");
    void fetchPasscodeHash()
      .then((hash) => {
        if (!cancelled) setMode(hash ? "signin" : "setup");
      })
      .catch((err: unknown) => {
        // A failed fetch is NOT first-run setup and NOT "unconfigured":
        // show the error with a retry, and never offer to set a new
        // passcode over the group's existing one.
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Couldn't load sign-in.",
          );
          setMode("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isUsablePasscode(code)) {
      setError("Enter the passcode.");
      return;
    }
    setBusy(true);
    try {
      const ok = await checkPasscode(code);
      if (!ok) {
        setError("That passcode didn't work — try again.");
        return;
      }
      markUnlocked("passcode");
      onUnlock();
      window.location.hash = "#/trips";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isUsablePasscode(code)) {
      setError("Choose a passcode first.");
      return;
    }
    if (code.trim() !== confirm.trim()) {
      setError("The two passcodes don't match.");
      return;
    }
    setBusy(true);
    try {
      await setPasscode(code);
      markUnlocked("passcode");
      onUnlock();
      window.location.hash = "#/trips";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the passcode.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "loading") {
    return <p className="py-16 text-center text-ink-soft">Loading…</p>;
  }

  if (mode === "error") {
    return (
      <div className="mx-auto max-w-md py-10">
        <h1 className="break-words text-[clamp(1.375rem,5vw,1.5rem)] font-black leading-tight">Sign-in didn&apos;t load</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {loadError ?? "Couldn't reach the trip data."} Your passcode
          has not changed — try again when you&apos;re back online.
        </p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep"
        >
          Try again
        </button>
        <AccountSignIn onUnlock={onUnlock} />
      </div>
    );
  }

  if (mode === "unconfigured") {
    return (
      <div className="mx-auto max-w-md py-10">
        <h1 className="break-words text-[clamp(1.375rem,5vw,1.5rem)] font-black leading-tight">Not set up yet</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          The site isn&apos;t connected to its trip data yet — the setup
          step (tables + first passcode) still needs to run. Check back
          soon.
        </p>
      </div>
    );
  }

  if (mode === "setup") {
    return (
      <div className="mx-auto max-w-md py-10">
        <h1 className="break-words text-[clamp(1.375rem,5vw,1.5rem)] font-black leading-tight">Set the passcode</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          You&apos;re the first one here — you&apos;re the admin. Pick a
          passcode for the group and share it with the people planning
          the trip. Only the passcode&apos;s hash is stored, never the
          passcode itself.
        </p>
        <form onSubmit={(e) => void handleSetup(e)} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-sm font-bold">Passcode</span>
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent"
              placeholder="Something the group will remember"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Confirm passcode</span>
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent"
              placeholder="Type it again"
            />
          </label>
          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {busy ? "Saving…" : "Set the passcode"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-10">
      <h1 className="break-words text-[clamp(1.375rem,5vw,1.5rem)] font-black leading-tight">Sign in</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        Enter the passcode your admin shared with you. It unlocks this
        tab — close the tab and you&apos;ll sign in again next time.
      </p>
      <form onSubmit={(e) => void handleSignIn(e)} className="mt-6 space-y-4">
        <label className="block">
          <span className="text-sm font-bold">Passcode</span>
          <input
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent"
            placeholder="The group's passcode"
          />
        </label>
        {error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50"
        >
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-ink-faint">
        Don&apos;t have the passcode? Ask your admin.
      </p>
      <AccountSignIn onUnlock={onUnlock} />
    </div>
  );
}
