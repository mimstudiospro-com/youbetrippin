import { useEffect, useState } from "react";
import {
  createTrip,
  fetchTripBySlug,
  isTripStatus,
  lines,
  parseCosts,
  parseItinerary,
  parsePlaces,
  unlines,
  unparseCosts,
  unparseItinerary,
  unparsePlaces,
  updateTrip,
} from "../lib/trips";
import type { TripDetails, TripStatus } from "../lib/trips";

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
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      {hint && <span className="block text-xs font-normal text-ink-faint">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base outline-none focus:border-accent";
const areaClass =
  "w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-base leading-relaxed outline-none focus:border-accent";

/**
 * New trip / edit trip. Each section of the plan is a textarea with a
 * simple format (documented under each field) so the whole trip is
 * editable without a huge form. Empty sections are dropped on save.
 */
export default function TripEditor({ slug }: { slug: string | null }) {
  const editing = slug !== null;
  const [loading, setLoading] = useState(editing);
  const [tripId, setTripId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [travelers, setTravelers] = useState("");
  const [status, setStatus] = useState<TripStatus>("planning");
  const [tagline, setTagline] = useState("");
  const [flights, setFlights] = useState("");
  const [travelNotes, setTravelNotes] = useState("");
  const [itinerary, setItinerary] = useState("");
  const [accommodations, setAccommodations] = useState("");
  const [costs, setCosts] = useState("");
  const [costNote, setCostNote] = useState("");
  const [thingsToConfirm, setThingsToConfirm] = useState("");
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [playlistNote, setPlaylistNote] = useState("");
  const [playlistTracks, setPlaylistTracks] = useState("");
  const [places, setPlaces] = useState("");
  const [bonusTitle, setBonusTitle] = useState("");
  const [bonusIntro, setBonusIntro] = useState("");
  const [bonusReading, setBonusReading] = useState("");
  const [bonusPlaces, setBonusPlaces] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing || !slug) return;
    let cancelled = false;
    void fetchTripBySlug(slug)
      .then((trip) => {
        if (cancelled) return;
        if (!trip) {
          setNotFound(true);
          return;
        }
        const d = trip.details;
        setTripId(trip.id);
        setName(trip.name);
        setStartDate(trip.start_date ?? "");
        setEndDate(trip.end_date ?? "");
        setTravelers(trip.travelers);
        setStatus(trip.status);
        setTagline(d.tagline ?? "");
        setFlights(unlines(d.flights));
        setTravelNotes(unlines(d.travelNotes));
        setItinerary(unparseItinerary(d.itinerary));
        setAccommodations(unlines(d.accommodations));
        setCosts(unparseCosts(d.costs));
        setCostNote(d.costNote ?? "");
        setThingsToConfirm(unlines(d.thingsToConfirm));
        setPlaylistTitle(d.playlist?.title ?? "");
        setPlaylistNote(d.playlist?.note ?? "");
        setPlaylistTracks(unlines(d.playlist?.tracks));
        setPlaces(unparsePlaces(d.places));
        setBonusTitle(d.bonus?.title ?? "");
        setBonusIntro(d.bonus?.intro ?? "");
        setBonusReading(unlines(d.bonus?.reading));
        setBonusPlaces(unparsePlaces(d.bonus?.places));
        setNotes(unlines(d.notes));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editing, slug]);

  function buildDetails(): TripDetails {
    const details: TripDetails = {};
    if (tagline.trim()) details.tagline = tagline.trim();
    const flightLines = lines(flights);
    if (flightLines.length > 0) details.flights = flightLines;
    const travelLines = lines(travelNotes);
    if (travelLines.length > 0) details.travelNotes = travelLines;
    const days = parseItinerary(itinerary);
    if (days.length > 0) details.itinerary = days;
    const accLines = lines(accommodations);
    if (accLines.length > 0) details.accommodations = accLines;
    const costLines = parseCosts(costs);
    if (costLines.length > 0) details.costs = costLines;
    if (costNote.trim()) details.costNote = costNote.trim();
    const confirmLines = lines(thingsToConfirm);
    if (confirmLines.length > 0) details.thingsToConfirm = confirmLines;
    const trackLines = lines(playlistTracks);
    if (playlistTitle.trim() || playlistNote.trim() || trackLines.length > 0) {
      details.playlist = {
        title: playlistTitle.trim(),
        note: playlistNote.trim(),
        tracks: trackLines,
      };
    }
    const placeLines = parsePlaces(places);
    if (placeLines.length > 0) details.places = placeLines;
    const bonusReadingLines = lines(bonusReading);
    const bonusPlaceLines = parsePlaces(bonusPlaces);
    if (
      bonusTitle.trim() ||
      bonusIntro.trim() ||
      bonusReadingLines.length > 0 ||
      bonusPlaceLines.length > 0
    ) {
      details.bonus = {
        title: bonusTitle.trim(),
        intro: bonusIntro.trim(),
        reading: bonusReadingLines,
        places: bonusPlaceLines,
      };
    }
    const noteLines = lines(notes);
    if (noteLines.length > 0) details.notes = noteLines;
    return details;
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
      if (editing && tripId) {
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
    <div className="mx-auto max-w-2xl py-6">
      <h1 className="text-3xl font-black tracking-tight">
        {editing ? "Edit trip" : "New trip"}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Build the plan — anyone signed in sees the same trip, so what
        you save here is what the group sees.
      </p>

      <form onSubmit={(e) => void handleSave(e)} className="mt-6 space-y-5">
        <Field label="Trip name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            placeholder="e.g. Fortlandia"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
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

        <Field
          label="Itinerary"
          hint="Start each day with “## Day — Title”, then one item per line."
        >
          <textarea
            rows={10}
            value={itinerary}
            onChange={(e) => setItinerary(e.target.value)}
            className={areaClass}
            placeholder={"## Thursday, April 22 — The Great Escape\n8:15 PM — Fly to Detroit."}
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

        <Field label="Places to check out" hint="One per line, as “Name — note”.">
          <textarea
            rows={6}
            value={places}
            onChange={(e) => setPlaces(e.target.value)}
            className={areaClass}
            placeholder={"Penny Drip — one of the city's coolest cafes / bars."}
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

        {error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-accent px-6 py-3 text-base font-bold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {busy ? "Saving…" : editing ? "Save changes" : "Create trip"}
          </button>
          <a
            href={editing ? `#/trip/${slug}` : "#/trips"}
            className="rounded-full border border-line bg-panel px-6 py-3 text-base font-bold hover:border-accent"
          >
            Cancel
          </a>
        </div>
      </form>
    </div>
  );
}
