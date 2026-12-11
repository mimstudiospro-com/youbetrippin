import { useEffect, useState } from "react";
import { mergeDetails, parseTravelerNames } from "../lib/planner";
import { mergeImportedItinerary } from "../lib/importer";
import { MembersPanel } from "./AccountPanels";
import {
  createTrip,
  fetchTripBySlug,
  isTripStatus,
  lines,
  parseCosts,
  parsePlaces,
  unlines,
  unparseCosts,
  unparsePlaces,
  updateTrip,
} from "../lib/trips";
import type {
  TripCheckItem,
  TripDay,
  TripDetails,
  TripExpense,
  TripLink,
  TripPlace,
  TripReservation,
  TripStatus,
} from "../lib/trips";
import {
  ChecklistEditor,
  ExpensesEditor,
  ItineraryEditor,
  LinksEditor,
  PasteImport,
  PlacesEditor,
  ReservationsEditor,
} from "./PlannerEditors";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="text-sm font-bold">{label}</span>
      {hint && <span className="block text-xs font-normal text-ink-faint">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

const inputClass =
  "min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent";
const areaClass =
  "min-w-0 w-full max-w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base leading-relaxed outline-none focus:border-accent";

/** Drop blank rows a structured editor may leave behind. */
const cleanDays = (days: TripDay[]): TripDay[] =>
  days
    .map((day) => ({
      ...day,
      day: day.day.trim(),
      title: day.title.trim(),
      items: day.items.filter((item) =>
        typeof item === "string" ? item.trim().length > 0 : item.title.trim().length > 0,
      ),
    }))
    .filter((day) => day.day || day.title || day.items.length > 0);

const cleanPlaces = (places: TripPlace[]): TripPlace[] =>
  places
    .map((p) => ({ ...p, name: p.name.trim(), note: p.note.trim() }))
    .filter((p) => p.name.length > 0);

const cleanChecklist = (items: TripCheckItem[]): TripCheckItem[] =>
  items.map((i) => ({ ...i, label: i.label.trim() })).filter((i) => i.label.length > 0);

/**
 * New trip / edit trip. Structured editors for itinerary, places,
 * budget, checklists, reservations, and links; simple textareas for
 * the free-form legacy sections. Saving merges into the stored
 * details, so unknown JSONB keys survive the round-trip.
 */
export default function TripEditor({ slug }: { slug: string | null }) {
  const editing = slug !== null;
  const [loading, setLoading] = useState(editing);
  const [tripId, setTripId] = useState<string | null>(null);
  const [originalDetails, setOriginalDetails] = useState<TripDetails>({});
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [travelers, setTravelers] = useState("");
  const [status, setStatus] = useState<TripStatus>("planning");
  const [tagline, setTagline] = useState("");
  const [flights, setFlights] = useState("");
  const [travelNotes, setTravelNotes] = useState("");
  const [itinerary, setItinerary] = useState<TripDay[]>([]);
  const [accommodations, setAccommodations] = useState("");
  const [costs, setCosts] = useState("");
  const [costNote, setCostNote] = useState("");
  const [thingsToConfirm, setThingsToConfirm] = useState("");
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [playlistNote, setPlaylistNote] = useState("");
  const [playlistTracks, setPlaylistTracks] = useState("");
  const [places, setPlaces] = useState<TripPlace[]>([]);
  const [bonusTitle, setBonusTitle] = useState("");
  const [bonusIntro, setBonusIntro] = useState("");
  const [bonusReading, setBonusReading] = useState("");
  const [bonusPlaces, setBonusPlaces] = useState("");
  const [notes, setNotes] = useState("");
  const [budgetTotal, setBudgetTotal] = useState("");
  const [expenses, setExpenses] = useState<TripExpense[]>([]);
  const [packing, setPacking] = useState<TripCheckItem[]>([]);
  const [todos, setTodos] = useState<TripCheckItem[]>([]);
  const [reservations, setReservations] = useState<TripReservation[]>([]);
  const [links, setLinks] = useState<TripLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing || !slug) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    void fetchTripBySlug(slug)
      .then((trip) => {
        if (cancelled) return;
        if (!trip) {
          setNotFound(true);
          return;
        }
        const d = trip.details;
        setTripId(trip.id);
        setOriginalDetails(d);
        setName(trip.name);
        setStartDate(trip.start_date ?? "");
        setEndDate(trip.end_date ?? "");
        setTravelers(trip.travelers);
        setStatus(trip.status);
        setTagline(d.tagline ?? "");
        setFlights(unlines(d.flights));
        setTravelNotes(unlines(d.travelNotes));
        setItinerary(d.itinerary ?? []);
        setAccommodations(unlines(d.accommodations));
        setCosts(unparseCosts(d.costs));
        setCostNote(d.costNote ?? "");
        setThingsToConfirm(unlines(d.thingsToConfirm));
        setPlaylistTitle(d.playlist?.title ?? "");
        setPlaylistNote(d.playlist?.note ?? "");
        setPlaylistTracks(unlines(d.playlist?.tracks));
        setPlaces(d.places ?? []);
        setBonusTitle(d.bonus?.title ?? "");
        setBonusIntro(d.bonus?.intro ?? "");
        setBonusReading(unlines(d.bonus?.reading));
        setBonusPlaces(unparsePlaces(d.bonus?.places));
        setNotes(unlines(d.notes));
        setBudgetTotal(d.budgetTotal ? String(d.budgetTotal) : "");
        setExpenses(d.expenses ?? []);
        setPacking(d.packing ?? []);
        setTodos(d.todos ?? []);
        setReservations(d.reservations ?? []);
        setLinks(d.links ?? []);
      })
      .catch((err: unknown) => {
        // A failed load must never present a blank editor: saving it
        // would overwrite the real trip (or create a duplicate).
        if (!cancelled) {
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
  }, [editing, slug, attempt]);

  function buildDetails(): TripDetails {
    const orUndefined = <T,>(value: T[] | string): T[] | string | undefined =>
      value.length > 0 ? value : undefined;

    const trackLines = lines(playlistTracks);
    const playlist =
      playlistTitle.trim() || playlistNote.trim() || trackLines.length > 0
        ? {
            ...originalDetails.playlist,
            title: playlistTitle.trim(),
            note: playlistNote.trim(),
            tracks: trackLines,
          }
        : undefined;

    // Bonus places stay a textarea; keep any extra fields (coords,
    // category…) a stored place already had, matched by name.
    const storedBonus = new Map(
      (originalDetails.bonus?.places ?? []).map((p) => [p.name, p]),
    );
    const bonusPlaceLines = parsePlaces(bonusPlaces).map((p) => ({
      ...storedBonus.get(p.name),
      ...p,
    }));
    const bonusReadingLines = lines(bonusReading);
    const bonus =
      bonusTitle.trim() ||
      bonusIntro.trim() ||
      bonusReadingLines.length > 0 ||
      bonusPlaceLines.length > 0
        ? {
            ...originalDetails.bonus,
            title: bonusTitle.trim(),
            intro: bonusIntro.trim(),
            reading: bonusReadingLines,
            places: bonusPlaceLines,
          }
        : undefined;

    const budget = Number(budgetTotal);
    return mergeDetails(originalDetails, {
      tagline: tagline.trim() || undefined,
      flights: orUndefined(lines(flights)) as string[] | undefined,
      travelNotes: orUndefined(lines(travelNotes)) as string[] | undefined,
      itinerary: orUndefined(cleanDays(itinerary)) as TripDay[] | undefined,
      accommodations: orUndefined(lines(accommodations)) as string[] | undefined,
      costs: orUndefined(parseCosts(costs)) as TripDetails["costs"],
      costNote: costNote.trim() || undefined,
      thingsToConfirm: orUndefined(lines(thingsToConfirm)) as string[] | undefined,
      playlist,
      places: orUndefined(cleanPlaces(places)) as TripPlace[] | undefined,
      bonus,
      notes: orUndefined(lines(notes)) as string[] | undefined,
      budgetTotal: budgetTotal.trim() && Number.isFinite(budget) && budget > 0 ? budget : undefined,
      expenses: orUndefined(
        expenses
          .map((e) => ({ ...e, label: e.label.trim() }))
          .filter((e) => e.label.length > 0 && e.amount > 0),
      ) as TripExpense[] | undefined,
      packing: orUndefined(cleanChecklist(packing)) as TripCheckItem[] | undefined,
      todos: orUndefined(cleanChecklist(todos)) as TripCheckItem[] | undefined,
      reservations: orUndefined(
        reservations
          .map((r) => ({ ...r, title: r.title.trim() }))
          .filter((r) => r.title.length > 0),
      ) as TripReservation[] | undefined,
      links: orUndefined(
        links
          .map((l) => ({ ...l, title: l.title.trim(), url: l.url.trim() }))
          .filter((l) => l.url.length > 0),
      ) as TripLink[] | undefined,
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Give the trip a name first.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError("The end date can't be before the start date.");
      return;
    }
    setBusy(true);
    try {
      const input = {
        name: name.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        travelers: travelers.trim(),
        status,
        details: buildDetails(),
      };
      if (editing) {
        if (!tripId) throw new Error("This trip hasn't loaded yet — try again.");
        await updateTrip(tripId, input);
        window.location.hash = `#/trip/${slug}`;
      } else {
        const newSlug = await createTrip(input);
        window.location.hash = `#/trip/${newSlug}`;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the trip.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="py-16 text-center text-ink-soft">Loading the trip…</p>;
  }

  if (loadError) {
    return (
      <div className="py-16 text-center">
        <p className="text-lg font-extrabold">This trip didn&apos;t load</p>
        <p className="mt-1 text-sm text-ink-soft">
          {loadError} Nothing was changed.
        </p>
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

  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="text-lg font-extrabold">That trip isn&apos;t here</p>
        <a href="#/trips" className="mt-2 inline-block text-sm font-bold text-accent">
          ← Back to trips
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto min-w-0 max-w-3xl py-6">
      <h1 className="break-words text-[clamp(1.75rem,5vw,1.875rem)] font-black leading-tight tracking-tight">
        {editing ? "Edit trip" : "New trip"}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Build the plan — anyone signed in sees the same trip, so what you save here is
        what the group sees.
      </p>

      {editing && slug && (
        <div className="mt-6">
          <MembersPanel slug={slug} />
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="mt-6 min-w-0 space-y-8">
        <div className="space-y-5">
          <Field label="Trip name">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="e.g. Fortlandia"
            />
          </Field>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Field label="Start date">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="End date">
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Who's going">
            <input
              type="text"
              value={travelers}
              onChange={(e) => setTravelers(e.target.value)}
              className={inputClass}
              placeholder="e.g. Brandon & Melissa, Drew & Darcie"
            />
          </Field>

          <Field label="Status">
            <select
              value={status}
              onChange={(e) => {
                if (isTripStatus(e.target.value)) setStatus(e.target.value);
              }}
              className={inputClass}
            >
              <option value="planning">Planning</option>
              <option value="booked">Booked</option>
              <option value="done">Done</option>
            </select>
          </Field>

          <Field label="Tagline">
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className={inputClass}
              placeholder="One line about the trip"
            />
          </Field>
        </div>

        <PasteImport
          onReservation={(reservation) => setReservations((prev) => [...prev, reservation])}
          onPlaces={(imported) => setPlaces((prev) => [...prev, ...imported])}
          onImport={(result) => {
            setReservations((prev) => [...prev, ...result.reservations]);
            if (result.itinerary.length > 0) {
              setItinerary((prev) => mergeImportedItinerary(prev, result.itinerary));
            }
          }}
        />

        <ReservationsEditor reservations={reservations} onChange={setReservations} />

        <ItineraryEditor days={itinerary} onChange={setItinerary} />

        <PlacesEditor places={places} onChange={setPlaces} />

        <ExpensesEditor
          expenses={expenses}
          budgetTotal={budgetTotal}
          onChange={setExpenses}
          onBudgetChange={setBudgetTotal}
          travelerNames={parseTravelerNames(travelers)}
        />

        <ChecklistEditor
          title="Packing checklist"
          items={packing}
          onChange={setPacking}
          starterButton
        />

        <ChecklistEditor title="To-do checklist" items={todos} onChange={setTodos} />

        <LinksEditor links={links} onChange={setLinks} />

        <div className="space-y-5">
          <Field label="Flights" hint="One flight per line.">
            <textarea
              rows={4}
              value={flights}
              onChange={(e) => setFlights(e.target.value)}
              className={areaClass}
              placeholder={"Thu Apr 22 • Delta EWR 8:15 PM → DTW 10:20 PM"}
            />
          </Field>

          <Field label="Getting there" hint="One note per line — driving, rental car, distances.">
            <textarea
              rows={3}
              value={travelNotes}
              onChange={(e) => setTravelNotes(e.target.value)}
              className={areaClass}
            />
          </Field>

          <Field label="Accommodations" hint="One per line.">
            <textarea
              rows={3}
              value={accommodations}
              onChange={(e) => setAccommodations(e.target.value)}
              className={areaClass}
            />
          </Field>

          <Field label="Estimated costs" hint="One per line, as “Label: value”.">
            <textarea
              rows={5}
              value={costs}
              onChange={(e) => setCosts(e.target.value)}
              className={areaClass}
              placeholder={"Flights: $1,228 total / $614 per couple"}
            />
          </Field>

          <Field label="Cost note">
            <input
              type="text"
              value={costNote}
              onChange={(e) => setCostNote(e.target.value)}
              className={inputClass}
              placeholder="e.g. Planning allowances only, not live quotes."
            />
          </Field>

          <Field label="Things to confirm" hint="One per line.">
            <textarea
              rows={5}
              value={thingsToConfirm}
              onChange={(e) => setThingsToConfirm(e.target.value)}
              className={areaClass}
            />
          </Field>

          <Field label="Playlist title">
            <input
              type="text"
              value={playlistTitle}
              onChange={(e) => setPlaylistTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Playlist note">
            <input
              type="text"
              value={playlistNote}
              onChange={(e) => setPlaylistNote(e.target.value)}
              className={inputClass}
              placeholder="e.g. TBD — a collaborative road-trip playlist."
            />
          </Field>
          <Field label="Playlist tracks" hint="One track per line.">
            <textarea
              rows={3}
              value={playlistTracks}
              onChange={(e) => setPlaylistTracks(e.target.value)}
              className={areaClass}
            />
          </Field>

          <Field label="Bonus section title" hint="Optional — e.g. a themed side quest.">
            <input
              type="text"
              value={bonusTitle}
              onChange={(e) => setBonusTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Bonus intro">
            <textarea
              rows={3}
              value={bonusIntro}
              onChange={(e) => setBonusIntro(e.target.value)}
              className={areaClass}
            />
          </Field>
          <Field label="Bonus reading" hint="One per line.">
            <textarea
              rows={3}
              value={bonusReading}
              onChange={(e) => setBonusReading(e.target.value)}
              className={areaClass}
            />
          </Field>
          <Field label="Bonus places" hint="One per line, as “Name — note”.">
            <textarea
              rows={5}
              value={bonusPlaces}
              onChange={(e) => setBonusPlaces(e.target.value)}
              className={areaClass}
            />
          </Field>

          <Field label="Notes" hint="One per line.">
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={areaClass}
            />
          </Field>
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50 sm:flex-none"
          >
            {busy ? "Saving…" : editing ? "Save changes" : "Create trip"}
          </button>
          <a
            href={editing ? `#/trip/${slug}` : "#/trips"}
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-line bg-panel px-6 py-3 text-center text-base font-bold hover:border-accent sm:flex-none"
          >
            Cancel
          </a>
        </div>
      </form>
    </div>
  );
}
