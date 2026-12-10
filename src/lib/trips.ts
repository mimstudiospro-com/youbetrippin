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
    .slice(0, 80);
}

/** "Apr 22–26, 2027" style range, or the single date, or "". */
export function formatDateRange(
  start: string | null,
  end: string | null,
): string {
  if (!start) return "";
  const startDate = new Date(`${start}T12:00:00`);
  const startLabel = startDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (!end || end === start) return startLabel;
  const endDate = new Date(`${end}T12:00:00`);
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

/** Normalize a raw Supabase row into a TripRow (details may be null
 * or a partial object). */
export function normalizeTrip(row: Record<string, unknown>): TripRow {
  const details =
    row["details"] && typeof row["details"] === "object"
      ? (row["details"] as TripDetails)
      : {};
  return {
    id: String(row["id"] ?? ""),
    slug: String(row["slug"] ?? ""),
    name: String(row["name"] ?? ""),
    start_date:
      typeof row["start_date"] === "string" ? row["start_date"] : null,
    end_date: typeof row["end_date"] === "string" ? row["end_date"] : null,
    travelers: String(row["travelers"] ?? ""),
    status: isTripStatus(row["status"]) ? row["status"] : "planning",
    details,
    created_at: String(row["created_at"] ?? ""),
    updated_at: String(row["updated_at"] ?? ""),
  };
}

/** All trips, newest first. Returns [] when unconfigured or when the
 * table does not exist yet (the parent runs the SQL later). */
export async function fetchTrips(): Promise<TripRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .select("*")
    .order("start_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []).map((row) => normalizeTrip(row as Record<string, unknown>));
}

/** One trip by slug, or null. */
export async function fetchTripBySlug(slug: string): Promise<TripRow | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from("youbetrippin_trips")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !data) return null;
  return normalizeTrip(data as Record<string, unknown>);
}

/** Insert a trip. Returns the new slug. Throws with a readable
 * message when the table is missing or the slug is taken. */
export async function createTrip(input: TripInput): Promise<string> {
  if (!supabaseConfigured || !supabase) {
    throw new Error("Trips are not connected yet — the site setup is not finished.");
  }
  const slug = slugify(input.name);
  if (!slug) throw new Error("Give the trip a name first.");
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
  const { error } = await supabase
    .from("youbetrippin_trips")
    .update({
      name: input.name.trim(),
      start_date: input.start_date,
      end_date: input.end_date,
      travelers: input.travelers.trim(),
      status: input.status,
      details: input.details,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Delete a trip by id. Throws with a readable message on failure. */
export async function deleteTrip(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error("Trips are not connected yet — the site setup is not finished.");
  }
  const { error } = await supabase
    .from("youbetrippin_trips")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}
