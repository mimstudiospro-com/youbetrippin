/**
 * Planner logic for the Wanderlog-style features: structured itinerary
 * items, places/maps, budget splits, checklists, reservations, search,
 * export (summary / .ics), starter templates, paste-to-import parsing,
 * and the offline trip cache. Pure functions where possible so they can
 * be unit-tested in Node; browser storage is guarded.
 */
import { splitItineraryItem } from "./itinerary";
import { normalizeTrip } from "./trips";
import { extractFlightFields, flightRouteLabel } from "./flights";
import type {
  PlaceStatus,
  ReservationType,
  TripCheckItem,
  TripDay,
  TripDetails,
  TripExpense,
  TripItineraryEntry,
  TripItineraryItem,
  TripPlace,
  TripReservation,
  TripRow,
} from "./types";

export type {
  PlaceStatus,
  ReservationType,
  TripCheckItem,
  TripExpense,
  TripItineraryEntry,
  TripItineraryItem,
  TripReservation,
} from "./types";

let idCounter = 0;
/** Short unique id for list rows (not security-sensitive). */
export function newId(): string {
  idCounter += 1;
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${rand}-${idCounter}`;
}

/**
 * Merge an editor patch into the stored details. Keys present in the
 * patch replace (or, when undefined, delete) the stored value; every
 * other key — including ones this version of the app doesn't know —
 * is preserved untouched. This fixes the old lossy rebuild that
 * dropped unknown JSONB keys on every edit.
 */
export function mergeDetails(
  original: TripDetails | undefined,
  patch: Partial<TripDetails>,
): TripDetails {
  const merged: TripDetails = { ...original };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

/** Move an item one step up/down; returns a new array (no-op at edges). */
export function moveItem<T>(items: T[], index: number, dir: -1 | 1): T[] {
  const target = index + dir;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) {
    return items;
  }
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/* ---------------- Itinerary items ---------------- */

/** Normalize a legacy string or structured entry for display/editing. */
export function asItineraryItem(entry: TripItineraryEntry): TripItineraryItem {
  if (typeof entry !== "string") return entry;
  const { label, text } = splitItineraryItem(entry);
  return { time: label ?? undefined, title: text };
}

/** One-line text form of an entry (search, summary, legacy textarea). */
export function itineraryEntryText(entry: TripItineraryEntry): string {
  if (typeof entry === "string") return entry;
  const parts = [entry.time, entry.title].filter(Boolean).join(" — ");
  return entry.note ? `${parts} (${entry.note})` : parts;
}

export const ITINERARY_CATEGORIES = [
  "travel",
  "food",
  "sightseeing",
  "activity",
  "lodging",
  "meeting",
  "free time",
  "other",
] as const;

export const PLACE_CATEGORIES = [
  "food",
  "drink",
  "coffee",
  "sightseeing",
  "shopping",
  "nature",
  "lodging",
  "other",
] as const;

export const EXPENSE_CATEGORIES = [
  "flights",
  "lodging",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
] as const;

/* ---------------- Places & maps ---------------- */

export interface PlaceFilter {
  query?: string;
  category?: string;
  status?: PlaceStatus | "all";
}

export function filterPlaces(places: TripPlace[], filter: PlaceFilter): TripPlace[] {
  const q = (filter.query ?? "").trim().toLowerCase();
  return places.filter((p) => {
    if (filter.category && filter.category !== "all" && (p.category ?? "") !== filter.category) {
      return false;
    }
    if (filter.status && filter.status !== "all" && (p.status ?? "want") !== filter.status) {
      return false;
    }
    if (!q) return true;
    return [p.name, p.note, p.category ?? "", p.address ?? "", ...(p.interested ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

export function hasCoords(place: TripPlace): place is TripPlace & { lat: number; lng: number } {
  return (
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    Math.abs(place.lat) <= 90 &&
    Math.abs(place.lng) <= 180
  );
}

function placeQuery(place: TripPlace): string {
  return hasCoords(place) ? `${place.lat},${place.lng}` : place.name;
}

/** Directions/search links — no API key needed for any of these. */
export function directionsUrls(place: TripPlace): {
  google: string;
  apple: string;
  osm: string;
} {
  const q = encodeURIComponent(placeQuery(place));
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    apple: `https://maps.apple.com/?daddr=${q}`,
    osm: hasCoords(place)
      ? `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=15/${place.lat}/${place.lng}`
      : `https://www.openstreetmap.org/search?query=${q}`,
  };
}

/** Manual place-search links (stand-in for a places API, which needs a key). */
export function mapSearchUrls(query: string): { google: string; osm: string } {
  const q = encodeURIComponent(query.trim());
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    osm: `https://www.openstreetmap.org/search?query=${q}`,
  };
}

/**
 * OpenStreetMap embed URL framing every place that has coordinates.
 * The embed supports a single marker, so the first pin gets the marker
 * and the rest are listed beside the map with their own links.
 */
export function osmEmbedUrl(places: TripPlace[]): string | null {
  const pinned = places.filter(hasCoords);
  if (pinned.length === 0) return null;
  const lats = pinned.map((p) => p.lat);
  const lngs = pinned.map((p) => p.lng);
  const padLat = Math.max(0.01, (Math.max(...lats) - Math.min(...lats)) * 0.2);
  const padLng = Math.max(0.01, (Math.max(...lngs) - Math.min(...lngs)) * 0.2);
  const bbox = [
    Math.min(...lngs) - padLng,
    Math.min(...lats) - padLat,
    Math.max(...lngs) + padLng,
    Math.max(...lats) + padLat,
  ]
    .map((n) => n.toFixed(5))
    .join(",");
  const first = pinned[0];
  return (
    `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}` +
    `&layer=mapnik&marker=${first.lat},${first.lng}`
  );
}

/** Add/remove a name from a place's interested list (case-insensitive). */
export function toggleInterested(place: TripPlace, name: string): TripPlace {
  const clean = name.trim();
  if (!clean) return place;
  const current = place.interested ?? [];
  const exists = current.some((n) => n.toLowerCase() === clean.toLowerCase());
  return {
    ...place,
    interested: exists
      ? current.filter((n) => n.toLowerCase() !== clean.toLowerCase())
      : [...current, clean],
  };
}

/** "Brandon & Melissa O'Larey, Drew & Darcie Kora" -> individual names. */
export function parseTravelerNames(travelers: string): string[] {
  return travelers
    .replace(/\([^)]*\)/g, " ")
    .split(/[,;&]|\band\b/i)
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
}

/* ---------------- Budget & splitting ---------------- */

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const toCents = (n: number) => Math.round(n * 100);

export interface BudgetSummary {
  spent: number;
  budget: number | null;
  remaining: number | null;
  byCategory: { category: string; total: number }[];
}

export function budgetSummary(
  expenses: TripExpense[],
  budgetTotal?: number,
): BudgetSummary {
  const spentCents = expenses.reduce((sum, e) => sum + toCents(e.amount || 0), 0);
  const byCat = new Map<string, number>();
  for (const e of expenses) {
    const cat = e.category?.trim() || "other";
    byCat.set(cat, (byCat.get(cat) ?? 0) + toCents(e.amount || 0));
  }
  const budget = typeof budgetTotal === "number" && budgetTotal > 0 ? budgetTotal : null;
  return {
    spent: spentCents / 100,
    budget,
    remaining: budget === null ? null : (toCents(budget) - spentCents) / 100,
    byCategory: [...byCat.entries()]
      .map(([category, cents]) => ({ category, total: cents / 100 }))
      .sort((a, b) => b.total - a.total),
  };
}

/**
 * Net balance per person in dollars: positive = the group owes them,
 * negative = they owe the group. The payer is credited the full
 * amount; each person in splitWith (or just the payer when empty)
 * is debited an equal share. Cent-exact: leftover cents go to the
 * first names so shares always sum to the amount.
 */
export function expenseBalances(expenses: TripExpense[]): Map<string, number> {
  const cents = new Map<string, number>();
  const add = (name: string, delta: number) =>
    cents.set(name, (cents.get(name) ?? 0) + delta);
  for (const e of expenses) {
    const total = toCents(e.amount || 0);
    if (total === 0) continue;
    const payer = e.paidBy?.trim();
    const sharers = (e.splitWith ?? []).map((n) => n.trim()).filter(Boolean);
    const split = sharers.length > 0 ? sharers : payer ? [payer] : [];
    if (payer) add(payer, total);
    if (split.length === 0) continue;
    const base = Math.floor(total / split.length);
    let remainder = total - base * split.length;
    for (const name of split) {
      const share = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
      add(name, -share);
    }
  }
  return new Map([...cents.entries()].map(([k, v]) => [k, v / 100]));
}

export interface Settlement {
  from: string;
  to: string;
  amount: number;
}

/** Greedy settle-up: fewest simple payments that zero every balance. */
export function settleUp(balances: Map<string, number>): Settlement[] {
  const debtors = [...balances.entries()]
    .filter(([, v]) => toCents(v) < 0)
    .map(([name, v]) => ({ name, cents: -toCents(v) }))
    .sort((a, b) => b.cents - a.cents);
  const creditors = [...balances.entries()]
    .filter(([, v]) => toCents(v) > 0)
    .map(([name, v]) => ({ name, cents: toCents(v) }))
    .sort((a, b) => b.cents - a.cents);
  const payments: Settlement[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const pay = Math.min(debtors[d].cents, creditors[c].cents);
    if (pay > 0) {
      payments.push({
        from: debtors[d].name,
        to: creditors[c].name,
        amount: pay / 100,
      });
    }
    debtors[d].cents -= pay;
    creditors[c].cents -= pay;
    if (debtors[d].cents === 0) d += 1;
    if (creditors[c].cents === 0) c += 1;
  }
  return payments;
}

/* ---------------- Checklists ---------------- */

export function checklistProgress(items: TripCheckItem[]): {
  done: number;
  total: number;
  percent: number;
} {
  const total = items.length;
  const done = items.filter((i) => i.done).length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/* ---------------- Reservations ---------------- */

export const RESERVATION_TYPES: ReservationType[] = [
  "flight",
  "lodging",
  "car",
  "activity",
  "other",
];

/** Upcoming first (soonest first), then past (most recent first), undated last. */
export function sortReservations(
  reservations: TripReservation[],
  now: Date = new Date(),
): TripReservation[] {
  const stamp = (r: TripReservation) => {
    if (!r.when) return null;
    const t = new Date(r.when).getTime();
    return Number.isNaN(t) ? null : t;
  };
  return [...reservations].sort((a, b) => {
    const ta = stamp(a);
    const tb = stamp(b);
    if (ta === null && tb === null) return 0;
    if (ta === null) return 1;
    if (tb === null) return -1;
    const aUpcoming = ta >= now.getTime();
    const bUpcoming = tb >= now.getTime();
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    return aUpcoming ? ta - tb : tb - ta;
  });
}

export function formatReservationWhen(when?: string): string {
  if (!when) return "";
  const hasTime = when.includes("T");
  const date = new Date(hasTime ? when : `${when}T12:00:00`);
  if (Number.isNaN(date.getTime())) return when;
  const day = date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (!hasTime) return day;
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} · ${time}`;
}

/* ---------------- Search within a trip ---------------- */

export function matchesQuery(query: string, ...fields: (string | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

export interface TripSearchResult {
  days: TripDay[];
  places: TripPlace[];
  reservations: TripReservation[];
  expenses: TripExpense[];
  matchCount: number;
}

/** Filter the searchable sections of a trip by one query string. */
export function searchTrip(details: TripDetails, query: string): TripSearchResult {
  const q = query.trim();
  const days = (details.itinerary ?? [])
    .map((day) => ({
      ...day,
      items: day.items.filter((item) =>
        matchesQuery(q, itineraryEntryText(item), day.day, day.title),
      ),
    }))
    .filter((day) => day.items.length > 0 || matchesQuery(q, day.day, day.title));
  const places = filterPlaces(details.places ?? [], { query: q });
  const reservations = (details.reservations ?? []).filter((r) =>
    matchesQuery(q, r.title, r.type, r.confirmation, r.note, r.when, r.airline, r.flightNumber, r.departAirport, r.arriveAirport),
  );
  const expenses = (details.expenses ?? []).filter((e) =>
    matchesQuery(q, e.label, e.category, e.paidBy, ...(e.splitWith ?? [])),
  );
  const matchCount = q
    ? days.reduce((n, d) => n + d.items.length, 0) +
      places.length +
      reservations.length +
      expenses.length
    : 0;
  return { days, places, reservations, expenses, matchCount };
}

/* ---------------- Export: summary + calendar ---------------- */

export function tripSummaryText(trip: TripRow): string {
  const d = trip.details;
  const out: string[] = [trip.name];
  const meta = [
    trip.start_date && trip.end_date
      ? `${trip.start_date} to ${trip.end_date}`
      : trip.start_date ?? "",
    trip.travelers,
    trip.status,
  ].filter(Boolean);
  if (meta.length > 0) out.push(meta.join(" · "));
  if (d.tagline) out.push(d.tagline);

  const section = (title: string, lines: string[]) => {
    if (lines.length === 0) return;
    out.push("", title, ...lines.map((l) => `- ${l}`));
  };

  section(
    "Reservations",
    sortReservations(d.reservations ?? []).map((r) =>
      [
        r.type,
        r.title,
        formatReservationWhen(r.when),
        flightRouteLabel(r),
        r.confirmation ? `confirmation ${r.confirmation}` : "",
        r.cost ? formatMoney(r.cost) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );

  if ((d.itinerary ?? []).length > 0) {
    out.push("", "Itinerary");
    for (const day of d.itinerary ?? []) {
      out.push(`  ${day.day}${day.title ? ` — ${day.title}` : ""}`);
      for (const item of day.items) {
        const done = typeof item !== "string" && item.done ? " [done]" : "";
        out.push(`  - ${itineraryEntryText(item)}${done}`);
      }
    }
  }

  section(
    "Places",
    (d.places ?? []).map((p) =>
      [
        p.name,
        p.category ? `(${p.category})` : "",
        p.status === "visited" ? "[visited]" : "",
        p.note ? `— ${p.note}` : "",
        (p.interested ?? []).length > 0
          ? `interested: ${(p.interested ?? []).join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    ),
  );

  const budget = budgetSummary(d.expenses ?? [], d.budgetTotal);
  if ((d.expenses ?? []).length > 0 || budget.budget !== null) {
    out.push(
      "",
      `Budget: spent ${formatMoney(budget.spent)}` +
        (budget.budget !== null
          ? ` of ${formatMoney(budget.budget)} (${formatMoney(budget.remaining ?? 0)} left)`
          : ""),
    );
    for (const s of settleUp(expenseBalances(d.expenses ?? []))) {
      out.push(`- ${s.from} pays ${s.to} ${formatMoney(s.amount)}`);
    }
  }

  const check = (title: string, items: TripCheckItem[] | undefined) =>
    section(
      title,
      (items ?? []).map(
        (i) => `${i.done ? "[x]" : "[ ]"} ${i.label}${i.assignee ? ` (${i.assignee})` : ""}`,
      ),
    );
  check("Packing", d.packing);
  check("To-do", d.todos);
  section(
    "Links",
    (d.links ?? []).map((l) => `${l.title}: ${l.url}${l.note ? ` — ${l.note}` : ""}`),
  );
  section("Notes", d.notes ?? []);
  return out.join("\n");
}

/** "8:15 PM" / "20:15" -> {h, m}; null for labels like "Morning". */
export function parseTimeLabel(label?: string): { h: number; m: number } | null {
  if (!label) return null;
  const match = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(label);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === "PM" && h < 12) h += 12;
  if (meridiem === "AM" && h === 12) h = 0;
  if (h > 23 || m > 59) return null;
  return { h, m };
}

function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function icsDateTime(date: Date): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}${pad2(date.getMinutes())}00`
  );
}

/**
 * Calendar export: one event per reservation, plus itinerary items
 * whose day has a date (explicit, or trip start + day index). Timed
 * items get a one-hour block; untimed items become all-day events.
 */
export function buildIcs(trip: TripRow, now: Date = new Date()): string {
  const d = trip.details;
  const stamp = `${icsDateTime(now)}Z`.replace(/(\d{8}T\d{4})00Z/, "$100Z");
  const events: string[] = [];
  const push = (uid: string, dtstart: string, summary: string, desc?: string) => {
    events.push(
      [
        "BEGIN:VEVENT",
        `UID:${uid}@youbetrippin`,
        `DTSTAMP:${stamp}`,
        dtstart,
        `SUMMARY:${icsEscape(summary)}`,
        ...(desc ? [`DESCRIPTION:${icsEscape(desc)}`] : []),
        "END:VEVENT",
      ].join("\r\n"),
    );
  };

  (d.reservations ?? []).forEach((r, i) => {
    if (!r.when) return;
    const date = new Date(r.when.includes("T") ? r.when : `${r.when}T12:00:00`);
    if (Number.isNaN(date.getTime())) return;
    const start = r.when.includes("T")
      ? `DTSTART:${icsDateTime(date)}`
      : `DTSTART;VALUE=DATE:${r.when.replace(/-/g, "")}`;
    push(
      `${trip.slug}-res-${i}`,
      start,
      `${trip.name}: ${r.title}`,
      [r.confirmation ? `Confirmation ${r.confirmation}` : "", r.note ?? "", r.link ?? ""]
        .filter(Boolean)
        .join("\n") || undefined,
    );
  });

  (d.itinerary ?? []).forEach((day, dayIndex) => {
    let iso = day.date;
    if (!iso && trip.start_date) {
      const base = new Date(`${trip.start_date}T12:00:00`);
      base.setDate(base.getDate() + dayIndex);
      iso = `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
    }
    if (!iso) return;
    day.items.forEach((entry, itemIndex) => {
      const item = asItineraryItem(entry);
      const time = parseTimeLabel(item.time);
      const start = time
        ? `DTSTART:${iso.replace(/-/g, "")}T${pad2(time.h)}${pad2(time.m)}00`
        : `DTSTART;VALUE=DATE:${iso.replace(/-/g, "")}`;
      push(
        `${trip.slug}-day${dayIndex}-item${itemIndex}`,
        start,
        `${trip.name}: ${item.title}`,
        item.note,
      );
    });
  });

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//YouBeTrippin//Trip export//EN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/* ---------------- Templates ---------------- */

export const STARTER_PACKING: TripCheckItem[] = [
  "ID / passport",
  "Phone charger",
  "Charging cable + power bank",
  "Toiletries",
  "Medications",
  "Weather-appropriate layers",
  "Comfortable walking shoes",
  "Meeting / dress clothes",
  "Snacks for the road",
  "Reusable water bottle",
  "Sunglasses",
  "Laundry bag",
].map((label) => ({ label, done: false }));

export interface ItineraryTemplate {
  name: string;
  days: TripDay[];
}

export const ITINERARY_TEMPLATES: ItineraryTemplate[] = [
  {
    name: "Weekend getaway",
    days: [
      {
        day: "Day 1",
        title: "Arrive & settle in",
        items: [
          { time: "9:00 AM", title: "Travel to destination", category: "travel" },
          { time: "12:00 PM", title: "Lunch near where you're staying", category: "food" },
          { time: "3:00 PM", title: "Check in, unpack, rest", category: "lodging" },
          { time: "6:30 PM", title: "Dinner + evening walk", category: "food" },
        ],
      },
      {
        day: "Day 2",
        title: "Explore",
        items: [
          { time: "9:00 AM", title: "Breakfast and coffee", category: "food" },
          { time: "10:00 AM", title: "Top sight from the wishlist", category: "sightseeing" },
          { time: "1:00 PM", title: "Lunch", category: "food" },
          { time: "3:00 PM", title: "Second sight or free time", category: "free time" },
          { time: "7:00 PM", title: "Dinner together", category: "food" },
        ],
      },
      {
        day: "Day 3",
        title: "Head home",
        items: [
          { time: "9:00 AM", title: "Slow breakfast, pack up", category: "food" },
          { time: "11:00 AM", title: "Check out", category: "lodging" },
          { time: "12:00 PM", title: "Travel home", category: "travel" },
        ],
      },
    ],
  },
  {
    name: "Road trip day",
    days: [
      {
        day: "Day 1",
        title: "On the road",
        items: [
          { time: "8:00 AM", title: "Load the car, fuel up, coffee", category: "travel" },
          { time: "11:00 AM", title: "Stretch / scenic stop", category: "activity" },
          { time: "1:00 PM", title: "Lunch in a town along the way", category: "food" },
          { time: "5:00 PM", title: "Arrive, check in", category: "lodging" },
          { time: "7:00 PM", title: "Dinner", category: "food" },
        ],
      },
    ],
  },
];

/** Append template items that aren't already on the list (by label). */
export function addStarterPacking(existing: TripCheckItem[]): TripCheckItem[] {
  const have = new Set(existing.map((i) => i.label.toLowerCase()));
  return [
    ...existing,
    ...STARTER_PACKING.filter((i) => !have.has(i.label.toLowerCase())).map((i) => ({
      ...i,
      id: newId(),
    })),
  ];
}

/* ---------------- Paste-to-import ---------------- */

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9,
  sept: 9, oct: 10, nov: 11, dec: 12,
};

function findDateTime(text: string): string | undefined {
  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const named = new RegExp(
    `(${Object.keys(MONTHS).join("|")})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`,
    "i",
  ).exec(text);
  const namedAlt = new RegExp(
    `(\\d{1,2})(?:st|nd|rd|th)?\\s+(${Object.keys(MONTHS).join("|")})\\.?\\s+(\\d{4})`,
    "i",
  ).exec(text);
  const slash = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]);
  } else if (named) {
    month = MONTHS[named[1].toLowerCase()]; day = Number(named[2]); year = Number(named[3]);
  } else if (namedAlt) {
    day = Number(namedAlt[1]); month = MONTHS[namedAlt[2].toLowerCase()]; year = Number(namedAlt[3]);
  } else if (slash) {
    month = Number(slash[1]); day = Number(slash[2]); year = Number(slash[3]);
  }
  if (!year || !month || !day || month > 12 || day > 31) return undefined;
  const datePart = `${year}-${pad2(month)}-${pad2(day)}`;
  const time = parseTimeLabel(text);
  return time ? `${datePart}T${pad2(time.h)}:${pad2(time.m)}` : datePart;
}

function guessReservationType(text: string): ReservationType {
  const t = text.toLowerCase();
  if (/\b(flight|airline|depart|boarding|gate|seat \d|delta|united|american airlines|southwest|jetblue|spirit|frontier)\b/.test(t)) return "flight";
  if (/\b(hotel|check-?in|check-?out|room|stay|airbnb|lodging|nights?)\b/.test(t)) return "lodging";
  if (/\b(rental car|car rental|pick ?up.*car|hertz|avis|enterprise|budget rent)\b/.test(t)) return "car";
  if (/\b(tour|ticket|museum|show|reservation for \d|table for)\b/.test(t)) return "activity";
  return "other";
}

/**
 * Heuristic parse of a pasted confirmation email/text into a draft
 * reservation for the user to review in the editor. Nothing is sent
 * anywhere; fields it can't find are left blank.
 */
export function parseConfirmation(text: string): TripReservation {
  const clean = text.trim();
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const codeMatch =
    /(?:confirmation|booking|reservation|record locator|itinerary|order)(?:\s*(?:code|number|no\.?))?\s*[:#]\s*([A-Z0-9]{5,10})\b/i.exec(clean) ??
    /(?:confirmation|booking|reservation|record locator)\s+(?:code|number)\s+([A-Z0-9]{5,10})\b/i.exec(clean) ??
    /\b(?=[A-Z0-9]*\d)([A-Z0-9]{6})\b/.exec(clean);
  const costMatch = /\$\s?([\d,]+(?:\.\d{2})?)/.exec(clean);
  const urlMatch = /https?:\/\/[^\s)]+/.exec(clean);
  const subjectLine = lines.find((l) => /^subject:\s*/i.test(l));
  const titleLine = subjectLine
    ? subjectLine.replace(/^subject:\s*/i, "")
    : lines.find(
        (l) =>
          l.length >= 4 &&
          !/^(hi|hello|dear|thanks|thank you|from:|to:|date:|sent:)\b/i.test(l),
      ) ?? "Reservation";
  const type = guessReservationType(clean);
  const when = findDateTime(clean);
  const flight = type === "flight" ? extractFlightFields(clean) : {};
  // Arrival: a second date/time after an "arriv…" cue, when present.
  let arriveTime: string | undefined;
  if (type === "flight") {
    const arriveIdx = clean.search(/\barriv/i);
    if (arriveIdx >= 0) {
      const found = findDateTime(clean.slice(arriveIdx));
      if (found && found !== when) arriveTime = found;
      else if (when?.includes("T")) {
        const t = parseTimeLabel(clean.slice(arriveIdx));
        if (t) arriveTime = `${when.slice(0, 10)}T${pad2(t.h)}:${pad2(t.m)}`;
      }
    }
  }
  return {
    id: newId(),
    type,
    title: titleLine.slice(0, 90),
    when,
    confirmation: codeMatch ? codeMatch[1].toUpperCase() : undefined,
    link: urlMatch ? urlMatch[0] : undefined,
    cost: costMatch ? Number(costMatch[1].replace(/,/g, "")) : undefined,
    note: clean.slice(0, 500),
    ...(type === "flight"
      ? { ...flight, departTime: when, arriveTime }
      : {}),
  };
}

/**
 * Parse a pasted list of places, one per line. Bullets/numbers are
 * stripped, "Name — note" / "Name - note" splits, and a URL on the
 * line becomes the place link.
 */
export function parsePlaceList(text: string): TripPlace[] {
  const places: TripPlace[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/^[-*•\d.)\s]+/, "").trim();
    if (!line) continue;
    const url = /https?:\/\/[^\s)]+/.exec(line);
    if (url) line = line.replace(url[0], "").trim().replace(/[-—:]+$/, "").trim();
    if (!line) continue;
    const split = line.indexOf(" — ") >= 0 ? line.indexOf(" — ") : line.indexOf(" - ");
    const sepLen = line.indexOf(" — ") >= 0 ? 3 : 3;
    const name = split >= 0 ? line.slice(0, split).trim() : line;
    const note = split >= 0 ? line.slice(split + sepLen).trim() : "";
    if (!name) continue;
    places.push({
      id: newId(),
      name,
      note,
      status: "want",
      ...(url ? { link: url[0] } : {}),
    });
  }
  return places;
}

/* ---------------- Offline cache ---------------- */

export interface CachedTrip {
  trip: TripRow;
  savedAt: string;
}

const cacheKey = (slug: string) => `youbetrippin:trip:${slug}`;

export function serializeCachedTrip(trip: TripRow, now: Date = new Date()): string {
  return JSON.stringify({ trip, savedAt: now.toISOString() } satisfies CachedTrip);
}

export function parseCachedTrip(raw: string | null): CachedTrip | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { trip, savedAt } = parsed as Partial<CachedTrip>;
    if (
      !trip ||
      typeof trip !== "object" ||
      typeof trip.slug !== "string" ||
      trip.slug.length === 0 ||
      typeof savedAt !== "string" ||
      Number.isNaN(new Date(savedAt).getTime())
    ) {
      return null;
    }
    // Run the cached copy through the same sanitizer as a live row:
    // a corrupted or old-shape cache must not crash the offline view.
    return {
      trip: normalizeTrip(trip as unknown as Record<string, unknown>),
      savedAt,
    };
  } catch {
    return null;
  }
}

/**
 * A user-entered link is only rendered as an href when it is a plain
 * http(s) or mailto URL. Anything else (javascript:, data:, a bare
 * word) returns null and renders as text — React throws on
 * javascript: hrefs, which would crash the whole trip page.
 */
export function safeHref(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ||
      url.protocol === "http:" ||
      url.protocol === "mailto:"
      ? trimmed
      : null;
  } catch {
    return null;
  }
}

export function cacheTrip(trip: TripRow): void {
  try {
    localStorage.setItem(cacheKey(trip.slug), serializeCachedTrip(trip));
  } catch {
    // Storage full/blocked — offline cache is best-effort.
  }
}

export function readCachedTrip(slug: string): CachedTrip | null {
  try {
    const cached = parseCachedTrip(localStorage.getItem(cacheKey(slug)));
    // A cache entry that somehow holds a different trip is ignored.
    return cached && cached.trip.slug === slug ? cached : null;
  } catch {
    return null;
  }
}
