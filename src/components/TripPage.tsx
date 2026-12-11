import { useEffect, useMemo, useRef, useState } from "react";
import { itineraryDayNumber, splitItineraryItem } from "../lib/itinerary";
import {
  asItineraryItem,
  buildIcs,
  cacheTrip,
  mergeDetails,
  readCachedTrip,
  searchTrip,
  tripSummaryText,
} from "../lib/planner";
import { spotifyEmbedUrl, spotifyTrackId } from "../lib/spotify";
import { deleteTrip, fetchTripBySlug, formatDateRange, updateTrip } from "../lib/trips";
import type { TripDay, TripDetails, TripRow } from "../lib/trips";
import {
  BudgetSection,
  ChecklistSection,
  LinksSection,
  MapSection,
  PlacesSection,
  ReservationsSection,
  Section,
  SuggestionsSection,
} from "./PlannerSections";
import { MembersPanel } from "./AccountPanels";

const toolbarBtn =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-panel px-4 py-2 text-center text-sm font-bold hover:border-accent disabled:opacity-50";

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Revoking synchronously can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The itinerary as a vertical timeline: one node per day, joined by a
 * spine, each day's events in order with their time as a chip. Legacy
 * string items render verbatim; structured items add category, note,
 * and a done checkbox. */
function ItineraryTimeline({
  days,
  onToggleDone,
}: {
  days: TripDay[];
  onToggleDone: (dayIndex: number, itemIndex: number) => void;
}) {
  return (
    <div className="relative">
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
            <h3 className="break-words text-base font-extrabold text-ink">
              {day.day}
              {day.title ? ` — ${day.title}` : ""}
            </h3>
            <ol className="mt-3 space-y-3">
              {day.items.map((entry, j) => {
                const structured = typeof entry !== "string";
                const item = asItineraryItem(entry);
                const label = structured
                  ? item.time ?? null
                  : splitItineraryItem(entry).label;
                const text = structured ? item.title : splitItineraryItem(entry).text;
                return (
                  <li key={item.id ?? j} className="flex items-start gap-2.5">
                    {structured ? (
                      <input
                        type="checkbox"
                        aria-label={`Mark "${text}" ${item.done ? "not done" : "done"}`}
                        checked={Boolean(item.done)}
                        onChange={() => onToggleDone(i, j)}
                        className="no-print mt-1 h-4 w-4 shrink-0 accent-[#0f766e]"
                      />
                    ) : label ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep">
                        {label}
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/50"
                      />
                    )}
                    <span className="min-w-0 flex-1 break-words">
                      {structured && label && (
                        <span className="mr-2 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep">
                          {label}
                        </span>
                      )}
                      <span className={item.done ? "text-ink-faint line-through" : undefined}>
                        {text}
                      </span>
                      {item.category && (
                        <span className="ml-2 rounded-full bg-panel-2 px-2 py-0.5 text-xs font-bold capitalize text-ink-soft">
                          {item.category}
                        </span>
                      )}
                      {item.note && <span className="block text-ink-faint">{item.note}</span>}
                    </span>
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
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Latest trip + a serialized save queue: two quick patches (e.g.
  // ticking two checkboxes) must apply on top of each other and save
  // in order, not race with a stale closure and lose one change.
  const tripRef = useRef<TripRow | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    },
    [],
  );

  function applyTrip(next: TripRow | null) {
    tripRef.current = next;
    setTrip(next);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    void fetchTripBySlug(slug)
      .then((found) => {
        if (cancelled) return;
        if (found) {
          applyTrip(found);
          setCachedAt(null);
          cacheTrip(found);
        } else {
          setNotFound(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // Fetch failed: fall back to the last-viewed copy so the plan
        // is still readable offline; with no cache, say so honestly
        // instead of "That trip isn't here".
        const cached = readCachedTrip(slug);
        if (cached) {
          applyTrip(cached.trip);
          setCachedAt(cached.savedAt);
        } else {
          setLoadError(
            err instanceof Error ? err.message : "Couldn't load this trip.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, attempt]);

  /** Optimistically apply a details patch and persist it, serialized
   * behind any save already in flight. */
  function patchDetails(patch: Partial<TripDetails>): Promise<void> {
    const current = tripRef.current;
    if (!current) return Promise.resolve();
    const previous = current;
    const next: TripRow = {
      ...current,
      details: mergeDetails(current.details, patch),
    };
    applyTrip(next);
    setSaveError(null);
    const save = saveQueueRef.current.then(async () => {
      try {
        await updateTrip(next.id, {
          name: next.name,
          start_date: next.start_date,
          end_date: next.end_date,
          travelers: next.travelers,
          status: next.status,
          details: next.details,
        });
        cacheTrip(next);
        setCachedAt(null);
      } catch (err) {
        // Roll back only when no newer patch has landed on top; a
        // newer patch's own save carries the merged details anyway.
        if (tripRef.current === next) applyTrip(previous);
        setSaveError(
          err instanceof Error
            ? `Couldn't save that change: ${err.message}`
            : "Couldn't save that change.",
        );
      }
    });
    saveQueueRef.current = save;
    return save;
  }

  async function handleDelete() {
    if (!trip) return;
    if (!window.confirm(`Delete "${trip.name}"? This can't be undone.`)) return;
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

  const search = useMemo(
    () => (trip ? searchTrip(trip.details, query) : null),
    [trip, query],
  );

  if (loading) {
    return <p className="py-16 text-center text-ink-soft">Loading the trip…</p>;
  }

  if (loadError && !trip) {
    return (
      <div className="py-16 text-center">
        <p className="text-lg font-extrabold">This trip didn&apos;t load</p>
        <p className="mt-1 text-sm text-ink-soft">{loadError}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border border-transparent bg-accent px-5 py-2.5 text-center text-sm font-bold text-white hover:bg-accent-deep"
        >
          Try again
        </button>
        <a href="#/trips" className="mt-4 block text-sm font-bold text-accent">
          ← Back to trips
        </a>
      </div>
    );
  }

  if (notFound || !trip || !search) {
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
  const searching = query.trim().length > 0;
  const statusLabel =
    trip.status === "planning" ? "Planning" : trip.status === "booked" ? "Booked" : "Done";
  const dateRange = formatDateRange(trip.start_date, trip.end_date);

  return (
    <div className="rise space-y-4 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <a href="#/trips" className="no-print inline-flex min-h-10 items-center text-sm font-bold text-accent">
            ← Trips
          </a>
          <h1 className="mt-1 break-words text-[clamp(1.875rem,6vw,2.25rem)] font-black leading-tight tracking-tight">{trip.name}</h1>
          <p className="mt-1 break-words text-sm font-semibold text-ink-soft">
            {dateRange}
            {dateRange && trip.travelers ? " · " : ""}
            {trip.travelers}
          </p>
          <span className="mt-2 inline-block rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-deep">
            {statusLabel}
          </span>
          {d.tagline && (
            <p className="mt-3 max-w-2xl break-words text-sm leading-relaxed text-ink-soft">{d.tagline}</p>
          )}
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a href={`#/trip/${trip.slug}/edit`} className={toolbarBtn}>
            Edit trip
          </a>
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="inline-flex min-h-10 items-center justify-center rounded-full border border-red-200 bg-red-50 px-4 py-2 text-center text-sm font-bold text-red-700 hover:border-red-400 disabled:opacity-50"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>

      {cachedAt && (
        <p className="rounded-xl bg-accent-soft px-4 py-3 text-sm font-semibold text-accent-deep">
          Showing the saved copy from {new Date(cachedAt).toLocaleString()} — the live
          trip couldn&apos;t be loaded (you may be offline). Changes need a connection.
        </p>
      )}
      {(deleteError ?? saveError) && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {deleteError ?? saveError}
        </p>
      )}

      <div className="no-print flex flex-wrap items-center gap-2">
        <input
          aria-label="Search this trip"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search itinerary, places, reservations, expenses…"
          className="min-w-0 flex-[1_1_16rem] rounded-full border border-line bg-panel px-4 py-2 text-sm outline-none focus:border-accent"
        />
        {searching && (
          <>
            <span className="text-sm font-semibold text-ink-soft">
              {search.matchCount} match{search.matchCount === 1 ? "" : "es"}
            </span>
            <button type="button" onClick={() => setQuery("")} className={toolbarBtn}>
              Clear
            </button>
          </>
        )}
        <button type="button" onClick={() => window.print()} className={toolbarBtn}>
          Print
        </button>
        <button
          type="button"
          className={toolbarBtn}
          onClick={() =>
            download(`${trip.slug}.json`, JSON.stringify(trip, null, 2), "application/json")
          }
        >
          Export JSON
        </button>
        <button
          type="button"
          className={toolbarBtn}
          onClick={() => download(`${trip.slug}.ics`, buildIcs(trip), "text/calendar")}
        >
          Calendar (.ics)
        </button>
        <button
          type="button"
          className={toolbarBtn}
          onClick={() => {
            if (!navigator.clipboard?.writeText) {
              setSaveError("Couldn't copy — clipboard access is unavailable here.");
              return;
            }
            void navigator.clipboard
              .writeText(tripSummaryText(trip))
              .then(() => {
                setCopied(true);
                if (copiedTimerRef.current !== null) {
                  window.clearTimeout(copiedTimerRef.current);
                }
                copiedTimerRef.current = window.setTimeout(
                  () => setCopied(false),
                  2000,
                );
              })
              .catch(() => setSaveError("Couldn't copy — your browser blocked clipboard access."));
          }}
        >
          {copied ? "Copied ✓" : "Copy summary"}
        </button>
      </div>

      {!searching && <SuggestionsSection trip={trip} />}

      <ReservationsSection reservations={search.reservations} slug={trip.slug} />

      {!searching && d.flights && d.flights.length > 0 && (
        <Section title="Travel at a glance">
          <ul className="list-disc space-y-1 pl-5">
            {d.flights.map((line, i) => (
              <li key={i} className="break-words">{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {!searching && d.travelNotes && d.travelNotes.length > 0 && (
        <Section title="Getting there">
          {d.travelNotes.map((line, i) => (
            <p key={i} className="break-words">{line}</p>
          ))}
        </Section>
      )}

      {(search.days.length > 0 || !searching) && (
        <Section title="Itinerary">
          {search.days.length === 0 ? (
            <p className="text-ink-faint">
              No itinerary yet.{" "}
              <a href={`#/trip/${trip.slug}/edit`} className="font-bold text-accent">
                Add days in Edit trip →
              </a>
            </p>
          ) : (
            <ItineraryTimeline
              days={search.days}
              onToggleDone={(dayIndex, itemIndex) => {
                // Map the (possibly search-filtered) row back to the
                // stored day/item by identity before toggling.
                const shownDay = search.days[dayIndex];
                const shownItem = shownDay.items[itemIndex];
                const itinerary = (d.itinerary ?? []).map((day) =>
                  day === shownDay || (day.day === shownDay.day && day.title === shownDay.title)
                    ? {
                        ...day,
                        items: day.items.map((entry) =>
                          entry === shownItem && typeof entry !== "string"
                            ? { ...entry, done: !entry.done }
                            : entry,
                        ),
                      }
                    : day,
                );
                void patchDetails({ itinerary });
              }}
            />
          )}
        </Section>
      )}

      <PlacesSection
        places={search.places}
        allPlaces={d.places ?? []}
        slug={trip.slug}
        onPatch={(patch) => void patchDetails(patch)}
      />

      {!searching && <MapSection places={d.places ?? []} slug={trip.slug} />}

      {!searching && d.accommodations && d.accommodations.length > 0 && (
        <Section title="Accommodations">
          <ul className="list-disc space-y-1 pl-5">
            {d.accommodations.map((line, i) => (
              <li key={i} className="break-words">{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {!searching && d.costs && d.costs.length > 0 && (
        <Section title="Estimated trip cost">
          {d.costNote && <p className="text-ink-faint">{d.costNote}</p>}
          <dl className="divide-y divide-line">
            {d.costs.map((cost, i) => (
              <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                <dt className="min-w-0 flex-1 break-words font-bold text-ink">{cost.label}</dt>
                <dd className="min-w-0 break-words text-right">{cost.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      <BudgetSection
        expenses={search.expenses}
        budgetTotal={d.budgetTotal}
        slug={trip.slug}
      />

      {!searching && (
        <>
          <ChecklistSection
            title="Packing"
            items={d.packing ?? []}
            slug={trip.slug}
            emptyText="No packing list yet — add items here or use the starter list in Edit trip."
            onChange={(packing) => void patchDetails({ packing })}
          />
          <ChecklistSection
            title="To-do"
            items={d.todos ?? []}
            slug={trip.slug}
            emptyText="Nothing on the to-do list yet."
            onChange={(todos) => void patchDetails({ todos })}
          />
        </>
      )}

      {!searching && d.thingsToConfirm && d.thingsToConfirm.length > 0 && (
        <Section title="Things to confirm">
          <ul className="list-disc space-y-1 pl-5">
            {d.thingsToConfirm.map((line, i) => (
              <li key={i} className="break-words">{line}</li>
            ))}
          </ul>
        </Section>
      )}

      {!searching && d.playlist && (
        <Section title={d.playlist.title || "Playlist"}>
          {d.playlist.note && <p className="text-ink-faint">{d.playlist.note}</p>}
          {d.playlist.tracks.some((track) => spotifyTrackId(track)) && (
            <p>
              These three are suggested openers to get it started — the playlist is open
              for the group to add to.
            </p>
          )}
          <div className="space-y-4">
            {d.playlist.tracks.map((track, i) => {
              const id = spotifyTrackId(track);
              if (!id) return <p key={i} className="break-all">{track}</p>;
              return (
                <div key={i}>
                  <p className="mb-1.5 break-words font-bold text-ink">{track}</p>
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

      {!searching && d.bonus && (
        <Section title={d.bonus.title}>
          {d.bonus.intro && <p>{d.bonus.intro}</p>}
          {d.bonus.reading.length > 0 && (
            <div>
              <h3 className="font-extrabold text-ink">Some reading before our trip</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {d.bonus.reading.map((line, i) => (
                  <li key={i} className="break-words">{line}</li>
                ))}
              </ul>
            </div>
          )}
          {d.bonus.places.length > 0 && (
            <ul className="space-y-2">
              {d.bonus.places.map((place, i) => (
                <li key={i} className="break-words">
                  <span className="font-bold text-ink">{place.name}</span>
                  {place.note ? ` — ${place.note}` : ""}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {!searching && (
        <LinksSection links={d.links ?? []} notes={d.notes ?? []} slug={trip.slug} />
      )}

      {!searching && <MembersPanel slug={trip.slug} />}
    </div>
  );
}
