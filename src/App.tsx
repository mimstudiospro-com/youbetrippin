import { useEffect, useRef, useState } from "react";
import { isUnlocked, markLocked, markUnlocked, unlockSource } from "./lib/passcode";
import { onPasswordRecovery, signOutAccount } from "./lib/auth";
import { claimPendingMemberships } from "./lib/members";
import { useAccountUser } from "./components/AccountPanels";
import { parseHash } from "./lib/routes";
import type { Route } from "./lib/routes";
import WelcomePage from "./components/WelcomePage";
import SignInPage from "./components/SignInPage";
import TripsPage from "./components/TripsPage";
import TripPage from "./components/TripPage";
import TripEditor from "./components/TripEditor";
import AdminPage from "./components/AdminPage";
import LegalPage from "./components/LegalPage";

function routeFromHash(): Route {
  return parseHash(window.location.hash);
}

/** Signed-in-only routes. */
function requiresUnlock(route: Route): boolean {
  return (
    route.view === "trips" ||
    route.view === "trip" ||
    route.view === "trip-new" ||
    route.view === "trip-edit" ||
    route.view === "admin"
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [unlocked, setUnlocked] = useState<boolean>(() => isUnlocked());
  const accountUser = useAccountUser();

  // A signed-in account (incl. returning from Google OAuth) also
  // unlocks this tab and claims pending trip invites. The passcode
  // path is untouched and always works on its own.
  const hadAccountUser = useRef(false);
  useEffect(() => {
    if (accountUser) {
      hadAccountUser.current = true;
      markUnlocked("account");
      setUnlocked(true);
      void claimPendingMemberships();
    } else if (hadAccountUser.current) {
      // The account session ended (sign-out elsewhere, expiry). Only
      // re-lock a tab the ACCOUNT unlocked; a passcode-unlocked tab
      // stays unlocked — the passcode path is independent.
      hadAccountUser.current = false;
      if (unlockSource() === "account") {
        markLocked();
        setUnlocked(false);
      }
    }
  }, [accountUser]);

  // A forgot-password email link lands on the site root; route to
  // the sign-in page, where the set-new-password form lives.
  useEffect(
    () =>
      onPasswordRecovery(() => {
        if (window.location.hash !== "#/signin") {
          window.location.hash = "#/signin";
        }
      }),
    [],
  );

  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash());
      setUnlocked(isUnlocked());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function handleSignOut() {
    markLocked();
    setUnlocked(false);
    void signOutAccount();
    window.location.hash = "#/";
  }

  const gated = requiresUnlock(route) && !unlocked;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="no-print border-b border-line bg-panel">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
          <div className="flex min-w-0 items-baseline gap-3">
            <a href="#/" className="inline-flex min-h-10 shrink-0 items-center">
              <span className="text-2xl font-black tracking-tight">
                YouBe<span className="text-accent">Trippin</span>
              </span>
            </a>
            <span className="hidden text-xs font-semibold uppercase tracking-[0.18em] text-ink-faint lg:inline">
              Plan trips together
            </span>
          </div>
          <nav className="ml-auto flex flex-wrap items-center justify-end gap-x-4 text-sm font-bold">
            <a href="#/trips" className="inline-flex min-h-10 items-center text-ink-soft hover:text-accent">
              Trips
            </a>
            {unlocked && (
              <a href="#/admin" className="inline-flex min-h-10 items-center text-ink-soft hover:text-accent">
                Admin
              </a>
            )}
            {accountUser && (
              <span className="hidden max-w-52 truncate text-xs font-semibold text-ink-faint lg:inline">
                {accountUser.email}
              </span>
            )}
            {unlocked ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex min-h-10 items-center text-ink-soft hover:text-accent"
              >
                Sign out
              </button>
            ) : (
              <a href="#/signin" className="inline-flex min-h-10 items-center text-ink-soft hover:text-accent">
                Sign in
              </a>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16">
        {route.view === "privacy" || route.view === "terms" ? (
          <LegalPage kind={route.view} />
        ) : gated ? (
          <div className="py-16 text-center">
            <p className="text-lg font-extrabold">Sign in first</p>
            <p className="mt-1 text-sm text-ink-soft">
              The trips live behind the group&apos;s passcode (or an account).
            </p>
            <a
              href="#/signin"
              className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep"
            >
              Sign in
            </a>
          </div>
        ) : route.view === "signin" ? (
          <SignInPage
            onUnlock={() => {
              setUnlocked(true);
            }}
          />
        ) : route.view === "trips" ? (
          <TripsPage />
        ) : route.view === "trip" ? (
          <TripPage slug={route.slug} />
        ) : route.view === "trip-new" ? (
          <TripEditor slug={null} />
        ) : route.view === "trip-edit" ? (
          <TripEditor slug={route.slug} />
        ) : route.view === "admin" ? (
          <AdminPage />
        ) : (
          <WelcomePage />
        )}
      </main>

      <footer className="no-print border-t border-line bg-panel">
        <div className="mx-auto flex max-w-5xl flex-col flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-4 text-center text-sm text-ink-faint sm:flex-row sm:text-left">
          <span>
            <span className="font-black text-ink">YouBeTrippin</span> — plan
            trips together
          </span>
          <span className="flex flex-wrap items-center justify-center gap-x-4">
            <a href="#/privacy" className="inline-flex min-h-10 items-center font-bold text-ink-soft hover:text-accent">
              Privacy
            </a>
            <a href="#/terms" className="inline-flex min-h-10 items-center font-bold text-ink-soft hover:text-accent">
              Terms
            </a>
            <span>© {new Date().getFullYear()} mimstudiospro</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
