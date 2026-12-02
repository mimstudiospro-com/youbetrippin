import { describe, expect, it } from "vitest";
import {
  formatDateRange,
  isTripStatus,
  lines,
  normalizeTrip,
  parseCosts,
  parseItinerary,
  parsePlaces,
  slugify,
  unparseCosts,
  unparseItinerary,
  unparsePlaces,
} from "../lib/trips";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Fortlandia")).toBe("fortlandia");
    expect(slugify("Fort Wayne 2027")).toBe("fort-wayne-2027");
    expect(slugify("  A Trip! To Detroit  ")).toBe("a-trip-to-detroit");
  });

  it("strips accents", () => {
    expect(slugify("Café Olé")).toBe("cafe-ole");
  });

  it("caps at 80 chars and drops stray hyphens", () => {
    expect(slugify("---")).toBe("");
    expect(slugify("a".repeat(100))).toHaveLength(80);
  });
});

describe("formatDateRange", () => {
  it("formats a range in the same year", () => {
    expect(formatDateRange("2027-04-22", "2027-04-26")).toBe(
      "Apr 22–26, 2027",
    );
  });

  it("formats a single date", () => {
    expect(formatDateRange("2027-04-22", null)).toBe("Apr 22, 2027");
    expect(formatDateRange("2027-04-22", "2027-04-22")).toBe("Apr 22, 2027");
  });

  it("returns empty when there is no start date", () => {
    expect(formatDateRange(null, null)).toBe("");
  });
});

describe("lines", () => {
  it("splits and drops blank lines", () => {
    expect(lines("a\n\n  b  \n\nc")).toEqual(["a", "b", "c"]);
    expect(lines("")).toEqual([]);
  });
});

describe("itinerary parsing", () => {
  const text = [
    "## Thursday, April 22 — The Great Escape",
    "8:15 PM — Fly to Detroit.",
    "10:20 PM — Land at DTW.",
    "## Friday, April 23 — A Little Detroit",
    "9:00 AM — Breakfast.",
  ].join("\n");

  it("parses days and items", () => {
    const days = parseItinerary(text);
    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      day: "Thursday, April 22",
      title: "The Great Escape",
      items: ["8:15 PM — Fly to Detroit.", "10:20 PM — Land at DTW."],
    });
    expect(days[1].day).toBe("Friday, April 23");
  });

  it("round-trips through unparse", () => {
    expect(parseItinerary(unparseItinerary(parseItinerary(text)))).toEqual(
      parseItinerary(text),
    );
  });

  it("drops lines before the first day header", () => {
    expect(parseItinerary("stray line\n## Monday — Day\nan item")).toHaveLength(1);
  });

  it("returns [] for empty text", () => {
    expect(parseItinerary("")).toEqual([]);
  });
});

describe("costs parsing", () => {
  it("parses label/value pairs and round-trips", () => {
    const costs = parseCosts("Flights: $1,228 total\nHotel(s): TBD");
    expect(costs).toEqual([
      { label: "Flights", value: "$1,228 total" },
      { label: "Hotel(s)", value: "TBD" },
    ]);
    expect(unparseCosts(costs)).toBe("Flights: $1,228 total\nHotel(s): TBD");
  });

  it("keeps a line without a colon as a label", () => {
    expect(parseCosts("Just a note")).toEqual([{ label: "Just a note", value: "" }]);
  });
});

describe("places parsing", () => {
  it("parses name/note pairs and round-trips", () => {
    const places = parsePlaces(
      "Penny Drip — coolest cafes / bars\nThe Abstract — Hip bougie bar.",
    );
    expect(places).toEqual([
      { name: "Penny Drip", note: "coolest cafes / bars" },
      { name: "The Abstract", note: "Hip bougie bar." },
    ]);
    expect(unparsePlaces(places)).toBe(
      "Penny Drip — coolest cafes / bars\nThe Abstract — Hip bougie bar.",
    );
  });

  it("keeps a line without the separator as a bare name", () => {
    expect(parsePlaces("Solo Spot")).toEqual([{ name: "Solo Spot", note: "" }]);
  });
});

describe("isTripStatus", () => {
  it("accepts only the three statuses", () => {
    expect(isTripStatus("planning")).toBe(true);
    expect(isTripStatus("booked")).toBe(true);
    expect(isTripStatus("done")).toBe(true);
    expect(isTripStatus("draft")).toBe(false);
    expect(isTripStatus(null)).toBe(false);
  });
});

describe("normalizeTrip", () => {
  it("fills defaults for missing details and status", () => {
    const trip = normalizeTrip({
      id: "1",
      slug: "x",
      name: "X",
      start_date: null,
      end_date: null,
      travelers: "",
      status: "weird",
      details: null,
      created_at: "",
      updated_at: "",
    });
    expect(trip.status).toBe("planning");
    expect(trip.details).toEqual({});
  });
});
