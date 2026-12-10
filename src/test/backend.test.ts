import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { oauthRedirectUrl } from "../lib/auth";
import { extractFlightFields, flightStatusLinks } from "../lib/flights";
import {
  emlToText,
  mergeImportedItinerary,
  parseEml,
  parseIcs,
  parseIcsDateTime,
  parseImportFile,
  parsePastedImport,
} from "../lib/importer";
import {
  canManageMembers,
  claimPendingMemberships,
  fetchTripMembers,
  inviteMember,
  isPlausibleEmail,
  myRoleIn,
  normalizeMember,
} from "../lib/members";
import {
  PlaceSearchCache,
  parseNominatimResults,
  parsePhotonResults,
  searchPlaces,
} from "../lib/placeSearch";
import { parseConfirmation } from "../lib/planner";
import { buildSmartSuggestions, tripDates } from "../lib/suggestions";
import type { TripRow } from "../lib/types";

/* ---------------- Fixtures ---------------- */

const ICS_FIXTURE = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:flight-1@example",
  "DTSTART:20270422T201500",
  "DTEND:20270422T222000",
  "SUMMARY:Delta flight DL 1234 EWR to DTW",
  "LOCATION:Newark (EWR)",
  "DESCRIPTION:Confirmation code: XK7P2Q\\, seat 14A",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:hotel-1@example",
  "DTSTART;VALUE=DATE:20270422",
  "SUMMARY:Hotel check-in — Dearborn Inn",
  "LOCATION:20301 Oakwood Blvd\\, Dearborn",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:folded@example",
  "DTSTART:20270423T100000",
  "SUMMARY:Detroit Institute of Arts — Diego Rivera murals and a very long title that",
  "  continues on a folded line",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const EML_FIXTURE = [
  "From: Delta Air Lines <delta@example.com>",
  "To: traveler@example.com",
  "Subject: Your flight receipt - EWR to DTW",
  "MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="BOUNDARY"',
  "",
  "--BOUNDARY",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "Delta flight DL 1234 departs EWR to DTW on April 22, 2027 at 8:15 PM.",
  "Arrives April 22, 2027 at 10:20 PM.",
  "Confirmation code: XK7P2Q",
  "Total charged: $614.00",
  "Manage your trip: https://delta.com/trips",
  "--BOUNDARY",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<html><body><p>HTML version should not win</p></body></html>",
  "--BOUNDARY--",
  "",
].join("\r\n");

const baseTrip: TripRow = {
  id: "1",
  slug: "fortlandia",
  name: "Fortlandia",
  start_date: "2027-04-22",
  end_date: "2027-04-26",
  travelers: "Brandon, Drew",
  status: "planning",
  created_at: "",
  updated_at: "",
  details: {},
};

/* ---------------- Flight fields & links ---------------- */

describe("flight fields", () => {
  it("extracts airline, number, and route from titles and text", () => {
    expect(extractFlightFields("Delta EWR → DTW")).toEqual({
      airline: "Delta",
      departAirport: "EWR",
      arriveAirport: "DTW",
    });
    expect(extractFlightFields("Flight DL 1234 from EWR to DTW")).toMatchObject({
      airline: "Delta",
      flightNumber: "DL1234",
      departAirport: "EWR",
      arriveAirport: "DTW",
    });
    expect(extractFlightFields("United Airlines flight 456")).toMatchObject({
      airline: "United",
      flightNumber: "UA456",
    });
    expect(extractFlightFields("Dinner with the group")).toEqual({});
  });

  it("builds manual lookup links, never for non-flights", () => {
    const links = flightStatusLinks({
      type: "flight",
      title: "Delta EWR → DTW",
      airline: "Delta",
      flightNumber: "DL1234",
      departAirport: "EWR",
      arriveAirport: "DTW",
      departTime: "2027-04-22T20:15",
    });
    expect(links.map((l) => l.label)).toEqual([
      "Google Flights lookup",
      "FlightAware lookup",
      "Delta status page",
    ]);
    expect(links[0].url).toContain("google.com/travel/flights");
    expect(links[0].url).toContain("EWR");
    expect(links[1].url).toBe("https://www.flightaware.com/live/flight/DL1234");
    expect(links[2].url).toContain("delta.com");
    expect(flightStatusLinks({ type: "lodging", title: "Hotel" })).toEqual([]);
  });

  it("parseConfirmation fills flight fields and arrival time", () => {
    const draft = parseConfirmation(
      [
        "Delta Air Lines — your flight is booked",
        "Flight DL 1234 EWR to DTW",
        "Departs April 22, 2027 at 8:15 PM",
        "Arrives April 22, 2027 at 10:20 PM",
        "Confirmation code: XK7P2Q",
      ].join("\n"),
    );
    expect(draft).toMatchObject({
      type: "flight",
      airline: "Delta",
      flightNumber: "DL1234",
      departAirport: "EWR",
      arriveAirport: "DTW",
      departTime: "2027-04-22T20:15",
      arriveTime: "2027-04-22T22:20",
      confirmation: "XK7P2Q",
    });
  });
});

/* ---------------- Import: paste / .ics / .eml ---------------- */

describe("importer", () => {
  it("parses an .ics fixture into reservations + itinerary days", () => {
    const result = parseIcs(ICS_FIXTURE);
    expect(result.reservations).toHaveLength(3);
    expect(result.reservations[0]).toMatchObject({
      type: "flight",
      when: "2027-04-22T20:15",
      arriveTime: "2027-04-22T22:20",
      confirmation: "XK7P2Q",
      flightNumber: "DL1234",
    });
    expect(result.reservations[1].when).toBe("2027-04-22");
    expect(result.itinerary[1].items[0]).toMatchObject({ title: expect.stringContaining("folded line") });
    expect(result.itinerary.map((d) => d.date)).toEqual(["2027-04-22", "2027-04-23"]);
    expect(result.itinerary[0].items).toHaveLength(2);
  });

  it("parses ICS datetimes: all-day, floating, and Z", () => {
    expect(parseIcsDateTime("20270422")).toEqual({
      date: "2027-04-22",
      iso: "2027-04-22",
    });
    expect(parseIcsDateTime("20270422T201500")).toMatchObject({
      time: "8:15 PM",
      iso: "2027-04-22T20:15",
    });
    expect(parseIcsDateTime("garbage")).toBeNull();
  });

  it("parses an .eml fixture, preferring the text part", () => {
    const { subject, text } = emlToText(EML_FIXTURE);
    expect(subject).toContain("EWR to DTW");
    expect(text).toContain("XK7P2Q");
    expect(text).not.toContain("HTML version");
    const result = parseEml(EML_FIXTURE);
    expect(result.reservations).toHaveLength(1);
    expect(result.reservations[0]).toMatchObject({
      type: "flight",
      flightNumber: "DL1234",
      confirmation: "XK7P2Q",
      cost: 614,
      title: "Your flight receipt - EWR to DTW",
    });
  });

  it("splits multi-confirmation pastes and sniffs file types", () => {
    const multi = parsePastedImport(
      "Hotel reservation\nCheck-in 04/22/2027\nBooking # H998877\n---\nDelta flight DL 1234 EWR to DTW\nConfirmation code: XK7P2Q",
    );
    expect(multi.reservations).toHaveLength(2);
    expect(multi.reservations[0].type).toBe("lodging");
    expect(multi.reservations[1].type).toBe("flight");
    expect(parseImportFile("trip.ics", ICS_FIXTURE).reservations).toHaveLength(3);
    expect(parseImportFile("mail.eml", EML_FIXTURE).reservations).toHaveLength(1);
    expect(parsePastedImport("").reservations).toEqual([]);
    expect(parseIcs("BEGIN:VCALENDAR\r\nEND:VCALENDAR").reservations).toEqual([]);
  });

  it("merges imported itinerary days without duplicates", () => {
    const existing = [
      { day: "Thursday, April 22", title: "Escape", date: "2027-04-22", items: [{ time: "8:15 PM", title: "Fly" }] },
    ];
    const merged = mergeImportedItinerary(existing, [
      {
        day: "Thursday, April 22",
        title: "",
        date: "2027-04-22",
        items: [
          { time: "8:15 PM", title: "Fly" },
          { time: "10:20 PM", title: "Land" },
        ],
      },
      { day: "Friday, April 23", title: "", date: "2027-04-23", items: ["DIA"] },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].items).toHaveLength(2);
    expect(merged[1].items).toEqual(["DIA"]);
  });
});

/* ---------------- Smart suggestions ---------------- */

describe("smart suggestions", () => {
  it("flags gaps on an empty trip and stays honest (rule-based ids)", () => {
    const suggestions = buildSmartSuggestions(baseTrip, new Date("2027-04-01T12:00:00"));
    const ids = suggestions.map((s) => s.id);
    expect(ids).toContain("no-itinerary");
    expect(ids).toContain("no-lodging");
    expect(ids).toContain("no-budget");
    expect(ids).toContain("no-packing");
    expect(suggestions[0].priority).toBeGreaterThanOrEqual(suggestions[1].priority);
    expect(suggestions.length).toBeLessThanOrEqual(12);
  });

  it("detects missing dates, unvisited places near the trip, open checklists", () => {
    const trip: TripRow = {
      ...baseTrip,
      details: {
        itinerary: [
          { day: "Thursday, April 22", title: "", date: "2027-04-22", items: ["Fly"] },
          { day: "Friday, April 23", title: "", date: "2027-04-23", items: [] },
        ],
        reservations: [
          { type: "lodging", title: "Hotel", confirmation: "ABC123" },
          { type: "flight", title: "Delta EWR → DTW" },
        ],
        budgetTotal: 100,
        expenses: [{ label: "Flights", amount: 150 }],
        packing: [{ label: "ID", done: true }, { label: "Charger" }],
        todos: [{ label: "Book car", done: true }],
        places: [{ name: "Penny Drip", note: "", status: "want" }],
        travelNotes: ["Drive to Fort Wayne, then Detroit"],
      },
    };
    const suggestions = buildSmartSuggestions(trip, new Date("2027-04-10T12:00:00"));
    const ids = suggestions.map((s) => s.id);
    expect(ids).toContain("empty-days");
    expect(ids).toContain("missing-days");
    expect(ids).toContain("over-budget");
    expect(ids).toContain("open-packing");
    expect(ids).toContain("unvisited-soon");
    expect(ids).toContain("no-confirmation");
    // Destination keyword ideas (Detroit / Fort Wayne) appear.
    expect(suggestions.some((s) => s.kind === "idea")).toBe(true);
  });

  it("tripDates expands the range and caps length", () => {
    expect(tripDates(baseTrip)).toEqual([
      "2027-04-22", "2027-04-23", "2027-04-24", "2027-04-25", "2027-04-26",
    ]);
    expect(tripDates({ ...baseTrip, start_date: null })).toEqual([]);
  });
});

/* ---------------- Place search ---------------- */

describe("place search", () => {
  it("parses Photon GeoJSON into name/address/coords/category", () => {
    const results = parsePhotonResults({
      features: [
        {
          geometry: { coordinates: [-85.1394, 41.0793] },
          properties: {
            name: "Penny Drip",
            housenumber: "816",
            street: "S Calhoun St",
            city: "Fort Wayne",
            state: "Indiana",
            postcode: "46802",
            country: "United States",
            osm_key: "amenity",
            osm_value: "cafe",
          },
        },
        { geometry: { coordinates: ["x", "y"] }, properties: { name: "Bad" } },
      ],
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      name: "Penny Drip",
      lat: 41.0793,
      lng: -85.1394,
      category: "coffee",
      source: "photon",
    });
    expect(results[0].address).toContain("816 S Calhoun St");
    expect(results[0].address).toContain("Fort Wayne");
  });

  it("parses Nominatim fallback results", () => {
    const results = parseNominatimResults([
      {
        lat: "42.3594",
        lon: "-83.0645",
        name: "Detroit Institute of Arts",
        display_name: "Detroit Institute of Arts, 5200, Woodward Avenue, Detroit",
        class: "tourism",
        type: "museum",
      },
    ]);
    expect(results[0]).toMatchObject({
      name: "Detroit Institute of Arts",
      category: "sightseeing",
      source: "nominatim",
    });
    expect(results[0].address).toContain("Woodward");
  });

  it("requires 3+ chars, caches, and falls back to Nominatim", async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("photon")
          ? { features: [] }
          : [{ lat: "1", lon: "2", name: "Fallback Place", display_name: "Fallback Place, Town" }],
    }));
    const cache = new PlaceSearchCache();
    expect(await searchPlaces("ab", { fetchFn, cache })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();

    const first = await searchPlaces("Fallback", { fetchFn, cache });
    expect(first[0].source).toBe("nominatim");
    expect(fetchFn).toHaveBeenCalledTimes(2); // photon, then nominatim

    const second = await searchPlaces("  fallback ", { fetchFn, cache });
    expect(second).toEqual(first);
    expect(fetchFn).toHaveBeenCalledTimes(2); // served from cache
  });

  it("propagates aborts and resolves [] on network failure", async () => {
    const aborting = vi.fn(async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    await expect(searchPlaces("somewhere", { fetchFn: aborting })).rejects.toThrow(
      "aborted",
    );
    const failing = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await searchPlaces("somewhere", { fetchFn: failing })).toEqual([]);
  });
});

/* ---------------- Members degradation ---------------- */

function mockClient(result: { data: unknown; error: unknown }): SupabaseClient {
  const chain = {
    select: () => chain,
    eq: () => chain,
    order: async () => result,
    insert: async () => result,
  };
  return {
    from: () => chain,
    rpc: async () => result,
  } as unknown as SupabaseClient;
}

describe("members", () => {
  it("degrades gracefully when the table is missing or unconfigured", async () => {
    const missing = mockClient({
      data: null,
      error: { code: "42P01", message: "relation does not exist" },
    });
    await expect(fetchTripMembers("fortlandia", null, missing)).resolves.toEqual({
      available: false,
      members: [],
      myRole: null,
    });
    await expect(fetchTripMembers("fortlandia", null, null)).resolves.toEqual({
      available: false,
      members: [],
      myRole: null,
    });
    await expect(claimPendingMemberships(missing)).resolves.toBe(0);
    await expect(claimPendingMemberships(null)).resolves.toBe(0);
  });

  it("normalizes rows, pending invites, and my role", async () => {
    const client = mockClient({
      data: [
        { id: "a", trip_slug: "fortlandia", user_id: "u1", email: "Hiram@Example.com", role: "owner" },
        { id: "b", trip_slug: "fortlandia", user_id: null, email: "drew@example.com", role: "editor" },
        { id: "c", trip_slug: "fortlandia", user_id: null, email: "bad@example.com", role: "superuser" },
      ],
      error: null,
    });
    const result = await fetchTripMembers(
      "fortlandia",
      { id: "u1", email: "hiram@example.com" },
      client,
    );
    expect(result.available).toBe(true);
    expect(result.members).toHaveLength(2); // invalid role dropped
    expect(result.members[1].pending).toBe(true);
    expect(result.myRole).toBe("owner");
    expect(canManageMembers(result.myRole)).toBe(true);
    expect(canManageMembers("viewer")).toBe(false);
    expect(myRoleIn(result.members, null)).toBeNull();
    expect(normalizeMember({ id: 1 })).toBeNull();
  });

  it("validates invite emails before touching the network", async () => {
    expect(isPlausibleEmail("drew@example.com")).toBe(true);
    expect(isPlausibleEmail("not-an-email")).toBe(false);
    await expect(
      inviteMember("fortlandia", "nope", "editor", { id: "u1", email: "h@e.com" }, null),
    ).rejects.toThrow("valid email");
  });

  it("builds the OAuth redirect from the site root", () => {
    expect(
      oauthRedirectUrl({ origin: "https://youbetrippin.mimstudiospro.com", pathname: "/" }),
    ).toBe("https://youbetrippin.mimstudiospro.com/");
    expect(oauthRedirectUrl(undefined)).toBeUndefined();
  });
});
