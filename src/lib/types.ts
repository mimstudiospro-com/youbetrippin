/**
 * Shared trip types. No imports here, so the seed can be loaded by
 * plain Node (scripts/seed-sql.mjs) to generate the SQL seed from the
 * same source the app uses.
 *
 * Everything beyond the original fields is optional and lives inside
 * the same `details` JSONB column — no schema migration. Legacy shapes
 * (string itinerary items, bare {name, note} places) keep working
 * alongside the structured ones.
 */

/** A structured itinerary entry. Legacy entries are plain strings. */
export interface TripItineraryItem {
  id?: string;
  /** Free-form time label, e.g. "9:00 AM" or "Morning". */
  time?: string;
  title: string;
  note?: string;
  category?: string;
  done?: boolean;
}

export type TripItineraryEntry = string | TripItineraryItem;

/** One day of an itinerary. */
export interface TripDay {
  day: string;
  title: string;
  /** Optional ISO date (YYYY-MM-DD); used for calendar export. */
  date?: string;
  items: TripItineraryEntry[];
}

/** One cost line, e.g. Flights: $1,228 total / $614 per couple. */
export interface TripCost {
  label: string;
  value: string;
}

export type PlaceStatus = "want" | "visited";

/** One place or spot, e.g. a Fort Wayne bar or a Detroit landmark. */
export interface TripPlace {
  id?: string;
  name: string;
  note: string;
  category?: string;
  link?: string;
  /** Street address, e.g. filled by place search. */
  address?: string;
  lat?: number;
  lng?: number;
  status?: PlaceStatus;
  /** Names of travelers interested in this place (lightweight votes). */
  interested?: string[];
}

/** One tracked expense, optionally split between named people. */
export interface TripExpense {
  id?: string;
  label: string;
  amount: number;
  category?: string;
  paidBy?: string;
  /** Names sharing the cost; empty/absent means the payer alone. */
  splitWith?: string[];
  /** ISO date (YYYY-MM-DD). */
  date?: string;
}

/** One packing or to-do checklist item. */
export interface TripCheckItem {
  id?: string;
  label: string;
  done?: boolean;
  assignee?: string;
  category?: string;
}

export type ReservationType =
  | "flight"
  | "lodging"
  | "car"
  | "activity"
  | "other";

/** One booking/reservation. */
export interface TripReservation {
  id?: string;
  type: ReservationType;
  title: string;
  /** ISO datetime (YYYY-MM-DDTHH:MM) or plain date. */
  when?: string;
  confirmation?: string;
  link?: string;
  note?: string;
  cost?: number;
  /** Flight-only fields (type === "flight"); all optional, JSONB-stored. */
  airline?: string;
  flightNumber?: string;
  departAirport?: string;
  arriveAirport?: string;
  /** ISO datetime (YYYY-MM-DDTHH:MM) departure / arrival. */
  departTime?: string;
  arriveTime?: string;
}

/** One saved link for the trip. */
export interface TripLink {
  id?: string;
  title: string;
  url: string;
  note?: string;
}

/**
 * The free-form body of a trip, stored as JSONB in `details`.
 * The index signature is deliberate: unknown keys written by other
 * tools/versions must survive an edit round-trip (see mergeDetails).
 */
export interface TripDetails {
  tagline?: string;
  flights?: string[];
  travelNotes?: string[];
  itinerary?: TripDay[];
  accommodations?: string[];
  costs?: TripCost[];
  costNote?: string;
  thingsToConfirm?: string[];
  playlist?: { title: string; note: string; tracks: string[] };
  bonus?: {
    title: string;
    intro: string;
    reading: string[];
    places: TripPlace[];
  };
  places?: TripPlace[];
  notes?: string[];
  /** Total trip budget in dollars, for the expense tracker. */
  budgetTotal?: number;
  expenses?: TripExpense[];
  packing?: TripCheckItem[];
  todos?: TripCheckItem[];
  reservations?: TripReservation[];
  links?: TripLink[];
  [key: string]: unknown;
}

export type TripStatus = "planning" | "booked" | "done";

export interface TripRow {
  id: string;
  slug: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  travelers: string;
  status: TripStatus;
  details: TripDetails;
  created_at: string;
  updated_at: string;
}

export interface TripInput {
  name: string;
  start_date: string | null;
  end_date: string | null;
  travelers: string;
  status: TripStatus;
  details: TripDetails;
}
