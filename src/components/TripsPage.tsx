import { useEffect, useState } from "react";
import { fetchTrips, formatDateRange } from "../lib/trips";
import type { TripRow } from "../lib/trips";
import { supabaseConfigured } from "../lib/supabase";

const STATUS_LABEL: Record<TripRow["status"], string> = {
  planning: "Planning",
  booked: "Booked",
  done: "Done",
};

/** Signed-in trips list. Fortlandia is first (earliest dates first). */
export default function TripsPage() {
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchTrips()
      .then((all) => {
        if (!cancelled) setTrips(all);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setLoadError(e instanceof Error ? e.message : "Failed to load trips");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="rise">
      <div className="flex flex-wrap items-end justify-between gap-3 py-6">
        <div>
          <h1 className="break-words text-[clamp(1.75rem,5vw,1.875rem)] font-black leading-tight tracking-tight">Trips</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Every trip your group is planning, in one place.
          </p>
        </div>
        <a
          href="#/trip/new"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-transparent bg-accent px-5 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep"
        >
          + New trip
        </a>
      </div>

      {!supabaseConfigured && (
        <p className="rounded-xl border border-line bg-panel-2 px-4 py-3 text-sm font-semibold text-ink-soft">
          Trips aren&apos;t connected yet — the site setup (tables) still
          needs to run.
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-ink-soft">Loading trips…</p>
      ) : loadError ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {loadError}
        </p>
      ) : trips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-panel p-10 text-center">
          <p className="text-lg font-extrabold">No trips yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
            Start one — give it a name, some dates, and the people going,
            then build the plan together.
          </p>
          <a
            href="#/trip/new"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border border-transparent bg-accent px-5 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep"
          >
            + Plan your first trip
          </a>
        </div>
      ) : (
        <div className="grid auto-rows-fr gap-4 sm:grid-cols-2">
          {trips.map((trip) => (
            <a
              key={trip.id}
              href={`#/trip/${trip.slug}`}
              className="rise flex h-full min-w-0 flex-col rounded-2xl border border-line bg-panel p-5 transition hover:border-accent"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="min-w-0 break-words text-xl font-extrabold tracking-tight">
                  {trip.name}
                </h2>
                <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-deep">
                  {STATUS_LABEL[trip.status]}
                </span>
              </div>
              {formatDateRange(trip.start_date, trip.end_date) && (
                <p className="mt-1 text-sm font-semibold text-ink-soft">
                  {formatDateRange(trip.start_date, trip.end_date)}
                </p>
              )}
              {trip.travelers && (
                <p className="mt-1 break-words text-sm text-ink-soft">{trip.travelers}</p>
              )}
              {trip.details.tagline && (
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-faint">
                  {trip.details.tagline}
                </p>
              )}
              <span className="mt-auto inline-block pt-3 text-sm font-bold text-accent">
                Open the trip →
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
