import { useEffect, useState } from "react";
import { isUnlocked, markLocked, markUnlocked } from "./lib/passcode";
import { signOutAccount } from "./lib/auth";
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
  useEffect(() => {
    if (accountUser) {
      markUnlocked();
      setUnlocked(true);
      void claimPendingMemberships();
    }
  }, [accountUser]);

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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4">
          <a href="#/" className="flex items-baseline gap-2">
            <span className="text-2xl font-black tracking-tight">
              YouBe<span className="text-accent">Trippin</span>
            </span>
          </a>
          <nav className="flex items-center gap-4 text-sm font-bold">
            <a href="#/trips" className="text-ink-soft hover:text-accent">
              Trips
            </a>
            {unlocked && (
              <a href="#/admin" className="text-ink-soft hover:text-accent">
                Admin
              </a>
            )}
            {accountUser && (
              <span className="hidden text-xs font-semibold text-ink-faint sm:inline">
                {accountUser.email}
              </span>
            )}
            {unlocked ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="text-ink-soft hover:text-accent"
              >
                Sign out
              </button>
            ) : (
              <a href="#/signin" className="text-ink-soft hover:text-accent">
                Sign in
              </a>
            )}
          </nav>
          <span className="hidden w-full text-xs font-semibold uppercase tracking-[0.18em] text-ink-faint lg:block">
            Plan trips together
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16">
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
              className="mt-4 inline-block rounded-full bg-accent px-6 py-3 text-base font-bold text-white hover:bg-accent-deep"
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
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 py-6 text-sm text-ink-faint sm:flex-row">
          <span>
            <span className="font-black text-ink">YouBeTrippin</span> — plan
            trips together
          </span>
          <span className="flex items-center gap-4">
            <a href="#/privacy" className="font-bold text-ink-soft hover:text-accent">
              Privacy
            </a>
            <a href="#/terms" className="font-bold text-ink-soft hover:text-accent">
              Terms
            </a>
            <span>© {new Date().getFullYear()} mimstudiospro</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
