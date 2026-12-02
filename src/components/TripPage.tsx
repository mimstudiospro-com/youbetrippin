import { useEffect, useState } from "react";
import { itineraryDayNumber, splitItineraryItem } from "../lib/itinerary";
import { spotifyEmbedUrl, spotifyTrackId } from "../lib/spotify";
import { deleteTrip, fetchTripBySlug, formatDateRange } from "../lib/trips";
import type { TripDay, TripRow } from "../lib/trips";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-2 text-sm leading-relaxed text-ink-soft">
        {children}
      </div>
    </section>
  );
}

/** The itinerary as a vertical timeline: one node per day, joined by a
 * spine, each day's events in order with their time as a chip. The
 * item strings are rendered verbatim — only their leading time/label
 * is pulled out for display. */
function ItineraryTimeline({ days }: { days: TripDay[] }) {
  return (
    <div className="relative">
      {/* The spine the day nodes hang from. */}
      <div
        aria-hidden="true"
        className="absolute bottom-2 left-[15px] top-2 w-px bg-line"
      />
      <ol className="space-y-8">
        {days.map((day, i) => (
          <li key={i} className="relative pl-11">
            <span
              aria-hidden="true"
              className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-xs font-black text-white ring-4 ring-panel"
            >
              {itineraryDayNumber(day.day, i + 1)}
            </span>
            <h3 className="text-base font-extrabold text-ink">
              {day.day}
              {day.title ? ` — ${day.title}` : ""}
            </h3>
            <ol className="mt-3 space-y-3">
              {day.items.map((item, j) => {
                const { label, text } = splitItineraryItem(item);
                return (
                  <li key={j} className="flex items-start gap-2.5">
                    {label ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep">
                        {label}
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/50"
                      />
                    )}
                    <span className="min-w-0 flex-1">{text}</span>
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Signed-in trip detail: the full plan, rendered from `details`. */
export default function TripPage({ slug }: { slug: string }) {
  const [trip, setTrip] = useState<TripRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchTripBySlug(slug)
      .then((found) => {
        if (cancelled) return;
        if (!found) setNotFound(true);
        else setTrip(found);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  async function handleDelete() {
    if (!trip) return;
    if (
      !window.confirm(
        `Delete "${trip.name}"? This can't be undone.`,
      )
    ) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTrip(trip.id);
      window.location.hash = "#/trips";
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Couldn't delete the trip.");
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return <p className="py-16 text-center text-ink-soft">Loading the trip…</p>;
  }

  if (notFound || !trip) {
    return (
      <div className="py-16 text-center">
        <p className="text-lg font-extrabold">That trip isn&apos;t here</p>
        <a href="#/trips" className="mt-2 inline-block text-sm font-bold text-accent">
          ← Back to trips
        </a>
      </div>
    );
  }

  const d = trip.details;
  const statusLabel =
    trip.status === "planning"
      ? "Planning"
      : trip.status === "booked"
        ? "Booked"
        : "Done";

  return (
    <div className="rise space-y-4 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a href="#/trips" className="text-sm font-bold text-accent">
            ← Trips
          </a>
          <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">
            {trip.name}
          </h1>
          <p className="mt-1 text-sm font-semibold text-ink-soft">
            {formatDateRange(trip.start_date, trip.end_date)}
            {formatDateRange(trip.start_date, trip.end_date) && trip.travelers ? " · " : ""}
            {trip.travelers}
          </p>
          <span className="mt-2 inline-block rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-deep">
            {statusLabel}
          </span>
          {d.tagline && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
              {d.tagline}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <a
            href={`#/trip/${trip.slug}/edit`}
            className="rounded-full border border-line bg-panel px-4 py-2 text-sm font-bold hover:border-accent"
          >
            Edit trip
          </a>
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="rounded-full border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-700 hover:border-red-400 disabled:opacity-50"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>

      {deleteError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {deleteError}
        </p>
      )}

      {d.flights && d.flights.length > 0 && (
        <Section title="Travel at a glance">
          <ul className="list-disc space-y-1 pl-5">
            {d.flights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {d.travelNotes && d.travelNotes.length > 0 && (
        <Section title="Getting there">
          {d.travelNotes.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </Section>
      )}

      {d.itinerary && d.itinerary.length > 0 && (
        <Section title="Itinerary">
          <ItineraryTimeline days={d.itinerary} />
        </Section>
      )}

      {d.accommodations && d.accommodations.length > 0 && (
        <Section title="Accommodations">
          <ul className="list-disc space-y-1 pl-5">
            {d.accommodations.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {d.costs && d.costs.length > 0 && (
        <Section title="Estimated trip cost">
          {d.costNote && <p className="text-ink-faint">{d.costNote}</p>}
          <dl className="divide-y divide-line">
            {d.costs.map((cost, i) => (
              <div key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <dt className="font-bold text-ink">{cost.label}</dt>
                <dd>{cost.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {d.thingsToConfirm && d.thingsToConfirm.length > 0 && (
        <Section title="Things to confirm">
          <ul className="list-disc space-y-1 pl-5">
            {d.thingsToConfirm.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {d.playlist && (
        <Section title={d.playlist.title || "Playlist"}>
          {d.playlist.note && <p className="text-ink-faint">{d.playlist.note}</p>}
          {d.playlist.tracks.some((track) => spotifyTrackId(track)) && (
            <p>
              These three are suggested openers to get it started — the
              playlist is open for the group to add to.
            </p>
          )}
          <div className="space-y-4">
            {d.playlist.tracks.map((track, i) => {
              const id = spotifyTrackId(track);
              if (!id) return <p key={i}>{track}</p>;
              return (
                <div key={i}>
                  <p className="mb-1.5 font-bold text-ink">{track}</p>
                  <iframe
                    title={`Spotify: ${track}`}
                    src={spotifyEmbedUrl(id)}
                    className="h-[152px] w-full rounded-xl"
                    frameBorder={0}
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {d.places && d.places.length > 0 && (
        <Section title="Places to check out">
          <ul className="space-y-2">
            {d.places.map((place, i) => (
              <li key={i}>
                <span className="font-bold text-ink">{place.name}</span>
                {place.note ? ` — ${place.note}` : ""}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {d.bonus && (
        <Section title={d.bonus.title}>
          {d.bonus.intro && <p>{d.bonus.intro}</p>}
          {d.bonus.reading.length > 0 && (
            <div>
              <h3 className="font-extrabold text-ink">Some reading before our trip</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {d.bonus.reading.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {d.bonus.places.length > 0 && (
            <ul className="space-y-2">
              {d.bonus.places.map((place, i) => (
                <li key={i}>
                  <span className="font-bold text-ink">{place.name}</span>
                  {place.note ? ` — ${place.note}` : ""}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {d.notes && d.notes.length > 0 && (
        <Section title="Notes">
          {d.notes.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </Section>
      )}
    </div>
  );
}
