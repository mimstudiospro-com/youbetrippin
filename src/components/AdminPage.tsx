import { useEffect, useState } from "react";
import {
  checkPasscode,
  fetchAdmins,
  setAdmins,
  setPasscode,
} from "../lib/settings";
import { isUsablePasscode } from "../lib/passcode";

/**
 * Admin area (signed in): change the shared passcode, and manage the
 * admins list — the record of who Hiram has designated as admins.
 * For v1, anyone signed in can open this page; the admins list is
 * the record, and Hiram is the first admin.
 */
export default function AdminPage() {
  const [admins, setAdminsState] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [newAdmin, setNewAdmin] = useState("");
  const [currentCode, setCurrentCode] = useState("");
  const [nextCode, setNextCode] = useState("");
  const [nextConfirm, setNextConfirm] = useState("");
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [passError, setPassError] = useState<string | null>(null);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adminsLoaded, setAdminsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchAdmins()
      .then((list) => {
        if (!cancelled) {
          setAdminsState(list);
          setAdminsLoaded(true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setAdminError(
            err instanceof Error
              ? err.message
              : "Couldn't load the admins list.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveAdmins(list: string[]) {
    setBusy(true);
    setAdminError(null);
    setAdminMsg(null);
    try {
      await setAdmins(list);
      setAdminsState(list);
      setAdminMsg("Admins updated.");
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : "Couldn't save admins.");
    } finally {
      setBusy(false);
    }
  }

  function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    const name = newAdmin.trim();
    if (!name) return;
    if (admins.includes(name)) {
      setAdminError(`${name} is already an admin.`);
      return;
    }
    setNewAdmin("");
    void saveAdmins([...admins, name]);
  }

  function handleRemoveAdmin(name: string) {
    if (admins.length <= 1) {
      setAdminError("Keep at least one admin.");
      return;
    }
    void saveAdmins(admins.filter((a) => a !== name));
  }

  async function handleChangePasscode(e: React.FormEvent) {
    e.preventDefault();
    setPassError(null);
    setPassMsg(null);
    if (!isUsablePasscode(currentCode) || !isUsablePasscode(nextCode)) {
      setPassError("Fill in the current passcode and the new one.");
      return;
    }
    if (nextCode.trim() !== nextConfirm.trim()) {
      setPassError("The new passcode and its confirmation don't match.");
      return;
    }
    if (nextCode.trim() === currentCode.trim()) {
      setPassError("The new passcode is the same as the current one.");
      return;
    }
    setBusy(true);
    try {
      const ok = await checkPasscode(currentCode);
      if (!ok) {
        setPassError("The current passcode didn't match.");
        return;
      }
      await setPasscode(nextCode);
      setCurrentCode("");
      setNextCode("");
      setNextConfirm("");
      setPassMsg("Passcode changed. Share the new one with the group.");
    } catch (err) {
      setPassError(err instanceof Error ? err.message : "Couldn't change the passcode.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="py-16 text-center text-ink-soft">Loading…</p>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 py-6">
      <div>
        <h1 className="break-words text-[clamp(1.75rem,5vw,1.875rem)] font-black leading-tight tracking-tight">Admin</h1>
        <p className="mt-1 text-sm text-ink-soft">
          The passcode and the admins list for this site. Share the
          passcode only with the people planning trips with you.
        </p>
      </div>

      <section className="rounded-2xl border border-line bg-panel p-5">
        <h2 className="text-lg font-extrabold">Change the passcode</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Only the new passcode&apos;s hash is stored — the passcode
          itself is never saved anywhere.
        </p>
        <form onSubmit={(e) => void handleChangePasscode(e)} className="mt-4 space-y-4">
          <label className="block">
            <span className="text-sm font-bold">Current passcode</span>
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={currentCode}
              onChange={(e) => setCurrentCode(e.target.value)}
              className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold">New passcode</span>
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={nextCode}
              onChange={(e) => setNextCode(e.target.value)}
              className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Confirm new passcode</span>
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={nextConfirm}
              onChange={(e) => setNextConfirm(e.target.value)}
              className="mt-1 min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent"
            />
          </label>
          {passError && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {passError}
            </p>
          )}
          {passMsg && (
            <p className="rounded-xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-800">
              {passMsg}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-transparent bg-accent px-6 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {busy ? "Saving…" : "Change passcode"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-line bg-panel p-5">
        <h2 className="text-lg font-extrabold">Admins</h2>
        <p className="mt-1 text-sm text-ink-soft">
          The people Hiram has designated as admins of this site. Admins
          are the ones who set and change the passcode.
        </p>
        <ul className="mt-4 space-y-2">
          {admins.map((name) => (
            <li
              key={name}
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel-2 px-4 py-2.5"
            >
              <span className="min-w-0 flex-1 break-words text-sm font-bold">{name}</span>
              <button
                type="button"
                onClick={() => handleRemoveAdmin(name)}
                disabled={busy || !adminsLoaded || admins.length <= 1}
                className="inline-flex min-h-10 shrink-0 items-center text-sm font-bold text-red-700 hover:text-red-900 disabled:opacity-40"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={handleAddAdmin} className="mt-4 flex gap-2">
          <input
            type="text"
            value={newAdmin}
            onChange={(e) => setNewAdmin(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent"
            placeholder="Add an admin by name"
          />
          <button
            type="submit"
            disabled={busy || !adminsLoaded}
            className="inline-flex min-h-[2.875rem] shrink-0 items-center justify-center rounded-full border border-transparent bg-accent px-5 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            Add
          </button>
        </form>
        {adminError && (
          <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {adminError}
          </p>
        )}
        {adminMsg && (
          <p className="mt-3 rounded-xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-800">
            {adminMsg}
          </p>
        )}
      </section>

      <p className="text-xs leading-relaxed text-ink-faint">
        Honest limit: the passcode keeps casual visitors out, but it is
        not real security — the passcode&apos;s hash is readable in the
        site&apos;s settings, and a short or guessable passcode can be
        brute-forced from it. Don&apos;t put anything sensitive in a
        trip.
      </p>
    </div>
  );
}
