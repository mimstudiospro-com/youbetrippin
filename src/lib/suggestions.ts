/**
 * "Smart suggestions" — a RULE-BASED engine over the trip's own data
 * (gaps, missing bookings, checklist/budget state, unvisited places)
 * plus template ideas keyed by destination words.
 *
 * This is deliberately NOT called AI: no model runs here. A real AI
 * version has an Edge Function scaffold at
 * supabase/functions/youbetrippin-ai-suggest/ that stays inert
 * (HTTP 501) until an OPENAI_API_KEY secret is configured.
 */
import { budgetSummary, checklistProgress } from "./planner";
import type { TripRow } from "./types";

export interface SmartSuggestion {
  id: string;
  kind: "gap" | "booking" | "budget" | "checklist" | "places" | "idea";
  title: string;
  detail: string;
  /** Higher first. */
  priority: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseIsoDay(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Every ISO date from start to end inclusive (capped at 62 days). */
export function tripDates(trip: TripRow): string[] {
  const start = parseIsoDay(trip.start_date);
  const end = parseIsoDay(trip.end_date) ?? start;
  if (!start || !end || end < start) return [];
  const dates: string[] = [];
  for (let t = start.getTime(); t <= end.getTime() && dates.length < 62; t += DAY_MS) {
    dates.push(isoDay(new Date(t)));
  }
  return dates;
}

const DESTINATION_IDEAS: { keywords: string[]; ideas: [string, string][] }[] = [
  {
    keywords: ["detroit"],
    ideas: [
      ["Detroit Institute of Arts", "The Rivera murals anchor a Detroit morning — pair with lunch in Midtown."],
      ["Motown Museum", "Tours sell out; reserve ahead rather than walking up."],
      ["Riverfront + Guardian Building", "A short downtown architecture walk fills a spare hour well."],
    ],
  },
  {
    keywords: ["fort wayne"],
    ideas: [
      ["Downtown Fort Wayne loop", "Coffee, a riverside walk, and one wishlist dinner make an easy evening."],
      ["Pick one anchor spot per day", "Fort Wayne rewards a slow pace — one must-do, then leave room for people."],
    ],
  },
  {
    keywords: ["beach", "coast", "ocean", "island", "florida", "hawaii", "caribbean"],
    ideas: [
      ["Sunrise or sunset swim", "Put one golden-hour beach block on the itinerary before days fill up."],
      ["Rainy-day backup", "Pick one indoor option (aquarium, museum, market) in case weather turns."],
      ["Sunscreen + shade plan", "Add reef-safe sunscreen and a shade/umbrella plan to packing."],
    ],
  },
  {
    keywords: ["mountain", "hiking", "national park", "colorado", "utah", "arizona", "desert"],
    ideas: [
      ["Trailhead early start", "Popular trails fill by mid-morning — schedule the big hike first thing."],
      ["Water + layers check", "Altitude/desert swings are real: water per person and a warm layer on the list."],
      ["Sunset viewpoint", "Choose one overlook for golden hour and note the drive back in the dark."],
    ],
  },
  {
    keywords: ["new york", "nyc", "manhattan", "brooklyn"],
    ideas: [
      ["One neighborhood per half-day", "Cluster sights by neighborhood to cut subway backtracking."],
      ["Book the headline sight", "Observation decks and popular museums need timed tickets."],
    ],
  },
  {
    keywords: ["chicago"],
    ideas: [
      ["Architecture boat tour", "The classic Chicago intro — book a morning slot before the river crowds."],
      ["Deep-dish decision", "Settle the pizza debate in the wishlist before you arrive."],
    ],
  },
  {
    keywords: ["road trip", "drive", "driving"],
    ideas: [
      ["Fuel + stretch stops", "Mark a stop every ~2 hours so the drive never becomes the day."],
      ["Offline maps", "Download the route area for dead zones before leaving."],
    ],
  },
];

const GENERIC_IDEAS: [string, string][] = [
  ["A coffee/breakfast anchor", "One reliable morning spot near where you're staying steadies every day."],
  ["Leave one unscheduled block", "A free afternoon is where the best trip stories usually happen."],
  ["Buffer before departure", "Aim to be packed and checked out well before the trip home."],
];

/**
 * Build suggestions for a trip. `now` is injectable for tests.
 * Returns at most 12, most important first.
 */
export function buildSmartSuggestions(
  trip: TripRow,
  now: Date = new Date(),
): SmartSuggestion[] {
  const d = trip.details;
  const out: SmartSuggestion[] = [];
  const push = (
    id: string,
    kind: SmartSuggestion["kind"],
    priority: number,
    title: string,
    detail: string,
  ) => out.push({ id, kind, priority, title, detail });

  if (trip.status === "done") {
    push("done", "idea", 1, "Trip complete", "Mark favorite places visited and settle any balances while it's fresh.");
    return out;
  }

  const dates = tripDates(trip);
  const start = parseIsoDay(trip.start_date);
  const daysUntil = start ? Math.ceil((start.getTime() - now.getTime()) / DAY_MS) : null;
  const soon = daysUntil !== null && daysUntil <= 30 && daysUntil >= -7;

  // --- Itinerary gaps ---
  const itinerary = d.itinerary ?? [];
  if (itinerary.length === 0) {
    push("no-itinerary", "gap", 90, "No itinerary yet",
      "Add day-by-day plans in Edit trip — even rough anchors help the group.");
  } else {
    const emptyDays = itinerary.filter((day) => day.items.length === 0);
    if (emptyDays.length > 0) {
      push("empty-days", "gap", 70, `${emptyDays.length} day${emptyDays.length === 1 ? " has" : "s have"} nothing planned`,
        emptyDays.map((day) => day.day).join(", ") + " — add an anchor activity or mark it free time on purpose.");
    }
    if (dates.length > 0) {
      const covered = new Set<string>();
      itinerary.forEach((day, i) => {
        const iso = day.date ?? dates[i];
        if (iso) covered.add(iso);
      });
      const missing = dates.filter((iso) => !covered.has(iso));
      if (missing.length > 0) {
        push("missing-days", "gap", 65, "Some trip dates have no itinerary day",
          `Missing: ${missing.join(", ")}. Add days so nothing falls through the cracks.`);
      }
    }
  }

  // --- Bookings ---
  const reservations = d.reservations ?? [];
  const hasType = (t: string) => reservations.some((r) => r.type === t);
  if (!hasType("lodging") && (d.accommodations ?? []).length === 0) {
    push("no-lodging", "booking", 95, "No lodging booked or noted",
      "Add a lodging reservation (or accommodation notes) so everyone knows where they're sleeping.");
  }
  if (!hasType("flight")) {
    if ((d.flights ?? []).length > 0) {
      push("flight-notes-only", "booking", 60, "Flights are notes, not reservations",
        "Turn the flight notes into flight reservations to get confirmation codes and lookup links in one place.");
    } else if (dates.length > 0) {
      push("no-flight", "booking", 55, "No flight reservation",
        "If you're flying, add the flight reservation; if you're driving, a car reservation or travel note covers it.");
    }
  }
  const noConfirmation = reservations.filter((r) => !r.confirmation);
  if (noConfirmation.length > 0) {
    push("no-confirmation", "booking", 50,
      `${noConfirmation.length} reservation${noConfirmation.length === 1 ? "" : "s"} missing a confirmation code`,
      noConfirmation.map((r) => r.title).join(", ") + " — codes save panic at check-in.");
  }
  if ((d.thingsToConfirm ?? []).length > 0) {
    push("things-to-confirm", "gap", 58, "Open things to confirm",
      `${(d.thingsToConfirm ?? []).length} item(s) still listed — knock one out and delete it from the list.`);
  }

  // --- Budget ---
  const budget = budgetSummary(d.expenses ?? [], d.budgetTotal);
  if (budget.budget === null) {
    push("no-budget", "budget", 45, "No trip budget set",
      "Set a total budget in Edit trip so spending has a yardstick.");
  } else if (budget.remaining !== null && budget.remaining < 0) {
    push("over-budget", "budget", 85, "Over budget",
      `Spent $${budget.spent.toFixed(2)} against a $${budget.budget.toFixed(2)} budget.`);
  } else if ((d.expenses ?? []).length === 0) {
    push("no-expenses", "budget", 30, "Budget set, no expenses logged",
      "Log shared costs as they happen so settle-up stays painless.");
  }

  // --- Checklists ---
  for (const [key, label] of [["packing", "Packing"], ["todos", "To-do"]] as const) {
    const items = d[key] ?? [];
    if (items.length === 0) {
      push(`no-${key}`, "checklist", key === "packing" ? 40 : 35,
        `No ${label.toLowerCase()} list yet`,
        key === "packing"
          ? "Use the starter packing list in Edit trip and trim it to fit."
          : "Capture bookings, reservations, and errands before they slip.");
    } else {
      const progress = checklistProgress(items);
      if (progress.done < progress.total) {
        push(`open-${key}`, "checklist", soon ? 75 : 38,
          `${label} list is ${progress.percent}% done`,
          `${progress.total - progress.done} item(s) still open${soon ? " and the trip is close" : ""}.`);
      }
    }
  }

  // --- Places ---
  const places = d.places ?? [];
  const unvisited = places.filter((p) => (p.status ?? "want") !== "visited");
  if (places.length === 0) {
    push("no-places", "places", 42, "Places wishlist is empty",
      "Search for spots in Edit trip (place search fills in address + map pin).");
  } else if (unvisited.length > 0 && soon) {
    push("unvisited-soon", "places", 68,
      `${unvisited.length} wishlist place${unvisited.length === 1 ? "" : "s"} still unvisited`,
      "The trip is near — pick the top few and slot them into specific days: " +
        unvisited.slice(0, 3).map((p) => p.name).join(", ") + ".");
  }
  const noCoords = places.filter(
    (p) => typeof p.lat !== "number" || typeof p.lng !== "number",
  );
  if (noCoords.length > 0 && places.length > 0) {
    push("places-no-coords", "places", 25,
      `${noCoords.length} place${noCoords.length === 1 ? "" : "s"} without a map pin`,
      "Re-add them via place search in Edit trip to get coordinates for the map.");
  }

  // --- Destination template ideas ---
  const haystack = [
    trip.name, d.tagline ?? "", trip.travelers,
    ...(d.travelNotes ?? []), ...(d.flights ?? []),
    ...places.map((p) => p.name),
    ...itinerary.flatMap((day) => [day.day, day.title]),
  ].join(" ").toLowerCase();
  let ideaCount = 0;
  for (const group of DESTINATION_IDEAS) {
    if (!group.keywords.some((k) => haystack.includes(k))) continue;
    for (const [title, detail] of group.ideas) {
      if (ideaCount >= 3) break;
      push(`idea-${title}`, "idea", 20 - ideaCount, title, detail);
      ideaCount += 1;
    }
    if (ideaCount >= 3) break;
  }
  if (ideaCount === 0) {
    GENERIC_IDEAS.forEach(([title, detail], i) =>
      push(`idea-generic-${i}`, "idea", 18 - i, title, detail),
    );
  }

  return out.sort((a, b) => b.priority - a.priority).slice(0, 12);
}
