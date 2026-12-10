import { describe, expect, it } from "vitest";
import {
  addStarterPacking,
  asItineraryItem,
  budgetSummary,
  buildIcs,
  checklistProgress,
  directionsUrls,
  expenseBalances,
  filterPlaces,
  formatMoney,
  itineraryEntryText,
  mergeDetails,
  moveItem,
  osmEmbedUrl,
  parseCachedTrip,
  parseConfirmation,
  parsePlaceList,
  parseTimeLabel,
  parseTravelerNames,
  searchTrip,
  serializeCachedTrip,
  settleUp,
  sortReservations,
  toggleInterested,
  tripSummaryText,
} from "../lib/planner";
import type { TripRow } from "../lib/types";

const trip: TripRow = {
  id: "1",
  slug: "fortlandia",
  name: "Fortlandia",
  start_date: "2027-04-22",
  end_date: "2027-04-26",
  travelers: "Brandon & Melissa O'Larey, Drew & Darcie Kora (Hiram hosting)",
  status: "planning",
  created_at: "",
  updated_at: "",
  details: {
    futureUnknownKey: { nested: [1, 2] },
    itinerary: [
      {
        day: "Thursday, April 22",
        title: "The Great Escape",
        items: [
          "8:15 PM — Fly to Detroit.",
          { time: "10:20 PM", title: "Land at DTW", category: "travel" },
        ],
      },
    ],
    places: [
      { name: "Penny Drip", note: "espresso martinis", category: "drink", status: "want", interested: ["Drew"] },
      { name: "DIA", note: "murals", category: "sightseeing", status: "visited", lat: 42.3594, lng: -83.0645 },
    ],
    budgetTotal: 2000,
    expenses: [
      { label: "Flights", amount: 1228, category: "flights", paidBy: "Hiram", splitWith: ["Hiram", "Drew"] },
      { label: "Dinner", amount: 90.01, category: "food", paidBy: "Drew", splitWith: ["Hiram", "Drew", "Darcie"] },
    ],
    packing: [
      { label: "ID", done: true },
      { label: "Charger", done: false, assignee: "Drew" },
    ],
    reservations: [
      { type: "lodging", title: "Hotel", when: "2027-04-22T23:30", confirmation: "ABC123" },
      { type: "flight", title: "Delta EWR-DTW", when: "2027-04-22T20:15" },
      { type: "other", title: "Old thing", when: "2020-01-01T10:00" },
      { type: "activity", title: "Undated tour" },
    ],
    links: [{ title: "DIA", url: "https://dia.org" }],
    notes: ["Five days away."],
  },
};

describe("mergeDetails", () => {
  it("preserves unknown keys and deletes undefined patch keys", () => {
    const merged = mergeDetails(trip.details, { tagline: "New", notes: undefined });
    expect(merged.futureUnknownKey).toEqual({ nested: [1, 2] });
    expect(merged.tagline).toBe("New");
    expect("notes" in merged).toBe(false);
    expect(merged.places).toHaveLength(2);
  });
});

describe("itinerary entries", () => {
  it("normalizes legacy strings and structured items", () => {
    expect(asItineraryItem("8:15 PM — Fly.")).toEqual({ time: "8:15 PM", title: "Fly." });
    expect(asItineraryItem({ title: "X", done: true }).done).toBe(true);
    expect(itineraryEntryText({ time: "9 AM", title: "Coffee", note: "good" })).toBe(
      "9 AM — Coffee (good)",
    );
  });
  it("moves items with edge no-ops", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("places & maps", () => {
  it("filters by text, category, and status", () => {
    const places = trip.details.places ?? [];
    expect(filterPlaces(places, { query: "espresso" })).toHaveLength(1);
    expect(filterPlaces(places, { category: "sightseeing" })[0].name).toBe("DIA");
    expect(filterPlaces(places, { status: "want" })[0].name).toBe("Penny Drip");
    expect(filterPlaces(places, { query: "drew" })).toHaveLength(1);
  });
  it("builds directions links from name or coords", () => {
    expect(directionsUrls({ name: "Penny Drip", note: "" }).google).toContain(
      "destination=Penny%20Drip",
    );
    expect(directionsUrls(trip.details.places![1]).apple).toContain("42.3594%2C-83.0645");
  });
  it("embeds OSM only when a place has coords", () => {
    expect(osmEmbedUrl([{ name: "X", note: "" }])).toBeNull();
    const url = osmEmbedUrl(trip.details.places ?? []);
    expect(url).toContain("openstreetmap.org/export/embed.html");
    expect(url).toContain("marker=42.3594,-83.0645");
  });
  it("toggles interested names case-insensitively", () => {
    const place = trip.details.places![0];
    expect(toggleInterested(place, "drew").interested).toEqual([]);
    expect(toggleInterested(place, "Melissa").interested).toEqual(["Drew", "Melissa"]);
    expect(toggleInterested(place, "  ")).toBe(place);
  });
  it("parses traveler names", () => {
    expect(parseTravelerNames(trip.travelers)).toEqual([
      "Brandon",
      "Melissa O'Larey",
      "Drew",
      "Darcie Kora",
    ]);
  });
});

describe("budget & splits", () => {
  it("summarizes spent, remaining, categories", () => {
    const s = budgetSummary(trip.details.expenses ?? [], 2000);
    expect(s.spent).toBe(1318.01);
    expect(s.remaining).toBe(681.99);
    expect(s.byCategory[0]).toEqual({ category: "flights", total: 1228 });
    expect(budgetSummary([], undefined).budget).toBeNull();
  });
  it("computes cent-exact balances and settle-up", () => {
    const balances = expenseBalances(trip.details.expenses ?? []);
    // Hiram paid 1228, owes 614 + 30.01; Drew paid 90.01, owes 614 + 30.00.
    expect(balances.get("Hiram")).toBe(583.99);
    expect(balances.get("Drew")).toBe(-553.99);
    expect(balances.get("Darcie")).toBe(-30);
    const payments = settleUp(balances);
    expect(payments).toEqual([
      { from: "Drew", to: "Hiram", amount: 553.99 },
      { from: "Darcie", to: "Hiram", amount: 30 },
    ]);
  });
  it("treats empty splitWith as payer-only and formats money", () => {
    const balances = expenseBalances([{ label: "Solo", amount: 10, paidBy: "Hiram" }]);
    expect(balances.get("Hiram")).toBe(0);
    expect(formatMoney(-1234.5)).toBe("-$1,234.50");
  });
});

describe("checklists & reservations", () => {
  it("reports progress", () => {
    expect(checklistProgress(trip.details.packing ?? [])).toEqual({
      done: 1,
      total: 2,
      percent: 50,
    });
    expect(checklistProgress([]).percent).toBe(0);
  });
  it("sorts upcoming first, undated last", () => {
    const sorted = sortReservations(trip.details.reservations ?? [], new Date("2027-01-01"));
    expect(sorted.map((r) => r.title)).toEqual([
      "Delta EWR-DTW",
      "Hotel",
      "Old thing",
      "Undated tour",
    ]);
  });
});

describe("search", () => {
  it("finds matches across sections", () => {
    const result = searchTrip(trip.details, "detroit");
    expect(result.days[0].items).toHaveLength(1);
    expect(searchTrip(trip.details, "penny").places).toHaveLength(1);
    expect(searchTrip(trip.details, "abc123").reservations).toHaveLength(1);
    expect(searchTrip(trip.details, "flights").expenses).toHaveLength(1);
    expect(searchTrip(trip.details, "").matchCount).toBe(0);
  });
});

describe("export", () => {
  it("builds a readable summary", () => {
    const text = tripSummaryText(trip);
    expect(text).toContain("Fortlandia");
    expect(text).toContain("Delta EWR-DTW");
    expect(text).toContain("Drew pays Hiram $553.99");
    expect(text).toContain("[x] ID");
  });
  it("builds an .ics with reservations and dated itinerary items", () => {
    const ics = buildIcs(trip, new Date("2026-12-10T12:00:00"));
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20270422T201500");
    expect(ics).toContain("SUMMARY:Fortlandia: Fly to Detroit.");
    expect(ics).toContain("Confirmation ABC123");
    expect(ics).not.toContain("Undated tour");
  });
  it("parses time labels", () => {
    expect(parseTimeLabel("8:15 PM")).toEqual({ h: 20, m: 15 });
    expect(parseTimeLabel("12:00 AM")).toEqual({ h: 0, m: 0 });
    expect(parseTimeLabel("Morning")).toBeNull();
  });
});

describe("templates", () => {
  it("adds starter packing without duplicates", () => {
    const once = addStarterPacking([{ label: "ID / passport", done: true }]);
    const twice = addStarterPacking(once);
    expect(twice).toHaveLength(once.length);
    expect(once.filter((i) => i.label === "ID / passport")).toHaveLength(1);
  });
});

describe("paste-to-import", () => {
  it("parses a flight confirmation", () => {
    const draft = parseConfirmation(
      [
        "Delta Air Lines — your flight is booked",
        "Confirmation code: XK7P2Q",
        "Departs April 22, 2027 at 8:15 PM from EWR",
        "Total charged: $614.00",
        "Manage: https://delta.com/trips",
      ].join("\n"),
    );
    expect(draft.type).toBe("flight");
    expect(draft.confirmation).toBe("XK7P2Q");
    expect(draft.when).toBe("2027-04-22T20:15");
    expect(draft.cost).toBe(614);
    expect(draft.link).toBe("https://delta.com/trips");
  });
  it("parses a hotel confirmation with slash date", () => {
    const draft = parseConfirmation("Hotel reservation\nCheck-in 04/22/2027\nBooking # H998877");
    expect(draft.type).toBe("lodging");
    expect(draft.when).toBe("2027-04-22");
    expect(draft.confirmation).toBe("H998877");
  });
  it("parses a place list with bullets, notes, and links", () => {
    const places = parsePlaceList(
      "- Penny Drip — espresso martinis\n2. DIA - murals\n* Night Train https://nighttrainbar.com\n\n",
    );
    expect(places.map((p) => p.name)).toEqual(["Penny Drip", "DIA", "Night Train"]);
    expect(places[0].note).toBe("espresso martinis");
    expect(places[2].link).toBe("https://nighttrainbar.com");
    expect(places[0].status).toBe("want");
  });
});

describe("offline cache", () => {
  it("round-trips and rejects garbage", () => {
    const raw = serializeCachedTrip(trip, new Date("2026-12-10T12:00:00Z"));
    expect(parseCachedTrip(raw)?.trip.slug).toBe("fortlandia");
    expect(parseCachedTrip("not json")).toBeNull();
    expect(parseCachedTrip(null)).toBeNull();
    expect(parseCachedTrip("{}")).toBeNull();
  });
});
