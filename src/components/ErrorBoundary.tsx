import { Component } from "react";
import type { ReactNode } from "react";

/** Last-resort guard: a render crash shows a reload prompt instead of
 * a blank page. Trip data lives in Supabase / the offline cache, so
 * reloading loses nothing already saved. */
export default class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error("YouBeTrippin crashed:", error);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-5 text-center text-ink">
        <div>
          <p className="text-lg font-extrabold">
            Something went wrong loading YouBeTrippin.
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Your trips are saved — reload to pick up where you left off.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border border-transparent bg-accent px-5 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
