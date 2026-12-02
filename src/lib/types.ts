/**
 * Shared trip types. No imports here, so the seed can be loaded by
 * plain Node (scripts/seed-sql.mjs) to generate the SQL seed from the
 * same source the app uses.
 */

/** One day of an itinerary. */
export interface TripDay {
  day: string;
  title: string;
  items: string[];
}

/** One cost line, e.g. Flights: $1,228 total / $614 per couple. */
export interface TripCost {
  label: string;
  value: string;
}

/** One place or spot, e.g. a Fort Wayne bar or a Detroit landmark. */
export interface TripPlace {
  name: string;
  note: string;
}

/** The free-form body of a trip, stored as JSONB in `details`. */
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
