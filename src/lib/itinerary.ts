/**
 * Timeline helpers for rendering an itinerary as a vertical journey.
 * These only re-present a trip's own item strings — they never edit,
 * reorder, or drop content. `splitItineraryItem` separates a leading
 * time/label ("3:45 PM (tentative)", "Morning", "OPTION A") from the
 * event text, and the two parts always rejoin to the original line.
 */

export interface ItineraryItemParts {
  /** Leading time/label, or null when the line has none. */
  label: string | null;
  /** The event text (the whole line when there is no label). */
  text: string;
}

const ITEM_SEPARATOR = " — ";

/**
 * Split "3:45 PM — Leave Bethel" into its time and its event text.
 * A line with no " — " (e.g. an open question like "Anthology?") has
 * no label and renders as plain event text.
 */
export function splitItineraryItem(item: string): ItineraryItemParts {
  const sep = item.indexOf(ITEM_SEPARATOR);
  if (sep === -1) return { label: null, text: item };
  const label = item.slice(0, sep);
  const text = item.slice(sep + ITEM_SEPARATOR.length);
  // Only a short leading label counts as a time/label; a long prefix
  // is part of the sentence, so the whole line stays the event text.
  if (label.length === 0 || label.length > 40 || text.length === 0) {
    return { label: null, text: item };
  }
  return { label, text };
}

/** Rejoin a split item — must always equal the original line. */
export function joinItineraryItem(parts: ItineraryItemParts): string {
  return parts.label === null
    ? parts.text
    : `${parts.label}${ITEM_SEPARATOR}${parts.text}`;
}

/**
 * The day-of-month number for a timeline marker, e.g. "Thursday,
 * April 22" -> 22. Falls back to the day's position (1-based) when
 * the day string carries no trailing number.
 */
export function itineraryDayNumber(day: string, fallback: number): number {
  const match = /(\d+)\s*$/.exec(day);
  if (!match) return fallback;
  const n = Number.parseInt(match[1], 10);
  return Number.isNaN(n) ? fallback : n;
}
