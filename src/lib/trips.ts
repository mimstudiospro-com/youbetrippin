import { supabase, supabaseConfigured } from "./supabase";
import type {
  TripCost,
  TripDay,
  TripDetails,
  TripInput,
  TripPlace,
  TripRow,
  TripStatus,
} from "./types";

export type {
  TripCheckItem,
  TripCost,
  TripDay,
  TripDetails,
  TripExpense,
  TripInput,
  TripItineraryEntry,
  TripItineraryItem,
  TripLink,
  TripPlace,
  TripReservation,
  TripRow,
  TripStatus,
} from "./types";

export const TRIP_STATUSES: TripStatus[] = ["planning", "booked", "done"];

export function isTripStatus(value: unknown): value is TripStatus {
  return (
    typeof value === "string" &&
    (TRIP_STATUSES as string[]).includes(value)
  );
}

/** "Fortlandia" -> "fortlandia"; "Fort Wayne 2027" -> "fort-wayne-2027". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    // The 80-char cut can land on a hyphen, which the slug format
    // check in the database rejects.
    .replace(/-+$/g, "");
}

/** "Apr 22–26, 2027" style range, or the single date, or "". */
export function formatDateRange(
  start: string | null,
  end: string | null,
): string {
  if (!start) return "";
  const startDate = new Date(`${start}T12:00:00`);
  if (Number.isNaN(startDate.getTime())) return "";
  const startLabel = startDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (!end || end === start) return startLabel;
  const endDate = new Date(`${end}T12:00:00`);
  if (Number.isNaN(endDate.getTime())) return startLabel;
  if (endDate.getFullYear() === startDate.getFullYear()) {
    // Built by hand: toLocaleDateString with day+year alone renders
    // oddly ("2027 (day: 26)") in some ICU builds.
    return `${startDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}–${endDate.getDate()}, ${endDate.getFullYear()}`;
  }
  return `${startLabel} – ${endDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}

/** Split a textarea into non-empty trimmed lines. */
export function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** Join lines back into textarea text. */
export function unlines(items: string[] | undefined): string {
  return (items ?? []).join("\n");
}

/**
 * Parse the itinerary textarea. Lines starting with "## " open a new
 * day ("## Thursday, April 22 — The Great Escape"); the lines after
 * it are that day's items until the next "## " line. Lines before the
 * first "## " are dropped.
 */
export function parseItinerary(text: string): TripDay[] {
  const days: TripDay[] = [];
  for (const line of lines(text)) {
    if (line.startsWith("## ")) {
      const header = line.slice(3).trim();
      const split = header.indexOf(" — ");
      days.push({
        day: split >= 0 ? header.slice(0, split) : header,
        title: split >= 0 ? header.slice(split + 3) : "",
        items: [],
      });
    } else if (days.length > 0) {
      days[days.length - 1].items.push(line);
    }
  }
  return days;
}

/** Render itinerary days back into the textarea format. */
export function unparseItinerary(days: TripDay[] | undefined): string {
  return (days ?? [])
    .map((d) =>
      [
        `## ${d.day}${d.title ? ` — ${d.title}` : ""}`,
        // Structured items flatten to "time — title" in this legacy
        // text format; the structured editor is the lossless path.
        ...d.items.map((item) =>
          typeof item === "string"
            ? item
            : [item.time, item.title].filter(Boolean).join(" — "),
        ),
      ].join("\n"),
    )
    .join("\n\n");
}

/** Parse "Label: value" cost lines. Lines without ": " keep the whole
 * line as the label and an empty value. */
export function parseCosts(text: string): TripCost[] {
  return lines(text).map((line) => {
    const split = line.indexOf(": ");
    return split >= 0
      ? { label: line.slice(0, split), value: line.slice(split + 2) }
      : { label: line, value: "" };
  });
}

export function unparseCosts(costs: TripCost[] | undefined): string {
  return (costs ?? [])
    .map((c) => (c.value ? `${c.label}: ${c.value}` : c.label))
    .join("\n");
}

/** Parse "Name — note" place lines. Lines without " — " keep the
 * whole line as the name and an empty note. */
export function parsePlaces(text: string): TripPlace[] {
  return lines(text).map((line) => {
    const split = line.indexOf(" — ");
    return split >= 0
      ? { name: line.slice(0, split), note: line.slice(split + 3) }
      : { name: line, note: "" };
  });
}

export function unparsePlaces(places: TripPlace[] | undefined): string {
  return (places ?? [])
    .map((p) => (p.note ? `${p.name} — ${p.note}` : p.name))
    .join("\n");
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const asString = (v: unknown): string => (typeof v === "string" ? v : "");
const stringArray = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined;
const recordArray = (
  v: unknown,
  required: string,
): Record<string, unknown>[] | undefined =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => isRecord(x) && typeof x[required] === "string")
    : undefined;

/**
 * Sanitize the free-form `details` JSONB. Unknown keys survive
 * untouched (mergeDetails contract), but every KNOWN key is checked
 * against its shape: a corrupted row or a stale offline cache (e.g.
 * itinerary as a string, places as an object) must degrade to
 * "that section is empty", never crash the trip page render.
 */
export function sanitizeDetails(raw: unknown): TripDetails {
  if (!isRecord(raw)) return {};
  const details: TripDetails = { ...raw };
  const setOrDelete = (key: string, value: unknown) => {
    if (value === undefined) delete details[key];
    else details[key] = value;
  };
  setOrDelete("tagline", typeof raw["tagline"] === "string" ? raw["tagline"] : undefined);
  setOrDelete("costNote", typeof raw["costNote"] === "string" ? raw["costNote"] : undefined);
  for (const key of ["flights", "travelNotes", "accommodations", "thingsToConfirm", "notes"]) {
    setOrDelete(key, stringArray(raw[key]));
  }
  setOrDelete(
    "itinerary",
    Array.isArray(raw["itinerary"])
      ? raw["itinerary"]
          .filter(isRecord)
          .map((day) => ({
            ...day,
            day: asString(day["day"]),
            title: asString(day["title"]),
            items: Array.isArray(day["items"])
              ? day["items"].filter(
                  (item) =>
                    typeof item === "string" ||
                    (isRecord(item) && typeof item["title"] === "string"),
                )
              : [],
          }))
      : undefined,
  );
  setOrDelete("costs", recordArray(raw["costs"], "label")?.map((c) => ({ ...c, value: asString(c["value"]) })));
  const places = (v: unknown) =>
    recordArray(v, "name")?.map((place) => {
      const clean: Record<string, unknown> = { ...place, note: asString(place["note"]) };
      for (const coord of ["lat", "lng"]) {
        if (typeof clean[coord] !== "number" || !Number.isFinite(clean[coord])) {
          delete clean[coord];
        }
      }
      if (clean["interested"] !== undefined) {
        clean["interested"] = stringArray(clean["interested"]) ?? [];
      }
      return clean;
    });
  setOrDelete("places", places(raw["places"]));
  setOrDelete(
    "expenses",
    recordArray(raw["expenses"], "label")?.filter(
      (e) => typeof e["amount"] === "number" && Number.isFinite(e["amount"]),
    ),
  );
  setOrDelete("packing", recordArray(raw["packing"], "label"));
  setOrDelete("todos", recordArray(raw["todos"], "label"));
  setOrDelete(
    "reservations",
    recordArray(raw["reservations"], "title")?.map((r) => ({
      ...r,
      type: ["flight", "lodging", "car", "activity", "other"].includes(
        r["type"] as string,
      )
        ? r["type"]
        : "other",
    })),
  );
  setOrDelete("links", recordArray(raw["links"], "url"));
  setOrDelete(
    "budgetTotal",
    typeof raw["budgetTotal"] === "number" &&
      Number.isFinite(raw["budgetTotal"]) &&
      raw["budgetTotal"] > 0
      ? raw["budgetTotal"]
      : undefined,
  );
  const playlist = raw["playlist"];
  setOrDelete(
    "playlist",
    isRecord(playlist)
      ? {
          ...playlist,
          title: asString(playlist["title"]),
          note: asString(playlist["note"]),
          tracks: stringArray(playlist["tracks"]) ?? [],
        }
      : undefined,
  );
  const bonus = raw["bonus"];
  setOrDelete(
    "bonus",
    isRecord(bonus)
      ? {
          ...bonus,
          title: asString(bonus["title"]),
          intro: asString(bonus["intro"]),
          reading: stringArray(bonus["reading"]) ?? [],
          places: places(bonus["places"]) ?? [],
        }
      : undefined,
  );
  return details;
}

const validDate = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(new Date(`${v}T12:00:00`).getTime())
    ? v
    : null;

/** Normalize a raw Supabase row (or a cached copy) into a TripRow. */
export function normalizeTrip(row: Record<string, unknown>): TripRow {
  return {
    id: asString(row["id"]),
    slug: asString(row["slug"]),
    name: asString(row["name"]),
    start_date: validDate(row["start_date"]),
    end_date: validDate(row["end_date"]),
    travelers: asString(row["travelers"]),
    status: isTripStatus(row["status"]) ? row["status"] : "planning",
    details: sanitizeDetails(row["details"]),
    created_at: asString(row["created_at"]),
    updated_at: asString(row["updated_at"]),
  };
}

/**
 * All trips, earliest first. Returns [] only when unconfigured;
 * a failed fetch THROWS so "offline" is never shown as "No trips
 * yet" (the trips page already renders a load error).
 */
export async function fetchTrips(): Promise<TripRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .select("*")
    .order("start_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  if (error) {
    throw new Error("Couldn't load trips — check your connection and try again.");
  }
  return (data ?? [])
    .filter(isRecord)
    .map((row) => normalizeTrip(row))
    .filter((trip) => trip.slug.length > 0);
}

/**
 * One trip by slug, or null when it genuinely does not exist.
 * A failed fetch THROWS so callers can fall back to the offline
 * cache / show a load error instead of "That trip isn't here".
 */
export async function fetchTripBySlug(slug: string): Promise<TripRow | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) {
    throw new Error("Couldn't load this trip — check your connection and try again.");
  }
  if (!data || !isRecord(data)) return null;
  return normalizeTrip(data);
}

/** Client-side mirror of the table checks, with readable messages
 * instead of raw Postgres constraint errors. */
function validateTripInput(input: TripInput): void {
  const name = input.name.trim();
  if (!name) throw new Error("Give the trip a name first.");
  if (name.length > 120) throw new Error("Keep the trip name under 120 characters.");
  if (input.start_date && input.end_date && input.end_date < input.start_date) {
    throw new Error("The end date can't be before the start date.");
  }
}

/** Insert a trip. Returns the new slug. Throws with a readable
 * message when the table is missing or the slug is taken. */
export async function createTrip(input: TripInput): Promise<string> {
  if (!supabaseConfigured || !supabase) {
    throw new Error("Trips are not connected yet — the site setup is not finished.");
  }
  validateTripInput(input);
  const slug = slugify(input.name);
  if (!slug) throw new Error("Give the trip a name with letters or numbers.");
  const { error } = await supabase.from("youbetrippin_trips").insert({
    slug,
    name: input.name.trim(),
    start_date: input.start_date,
    end_date: input.end_date,
    travelers: input.travelers.trim(),
    status: input.status,
    details: input.details,
  });
  if (error) {
    if (error.code === "23505") {
      throw new Error(`A trip named "${input.name.trim()}" already exists.`);
    }
    throw new Error(error.message);
  }
  return slug;
}

/** Update a trip by id. Throws with a readable message on failure. */
export async function updateTrip(id: string, input: TripInput): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error("Trips are not connected yet — the site setup is not finished.");
  }
  validateTripInput(input);
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .update({
      name: input.name.trim(),
      start_date: input.start_date,
      end_date: input.end_date,
      travelers: input.travelers.trim(),
      status: input.status,
      details: input.details,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  // An update matching zero rows is not an error in PostgREST, but
  // it means the save silently went nowhere (trip deleted elsewhere).
  if (!data) throw new Error("This trip no longer exists — reload the page.");
}

/** Delete a trip by id. Throws with a readable message on failure. */
export async function deleteTrip(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error("Trips are not connected yet — the site setup is not finished.");
  }
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("This trip was already deleted.");
}
