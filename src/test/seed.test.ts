import { describe, expect, it } from "vitest";
import {
  FORTLANDIA_DETAILS,
  FORTLANDIA_INPUT,
  FORTLANDIA_SLUG,
} from "../lib/seed";
import { parseItinerary, unparseItinerary } from "../lib/trips";

/**
 * The Fortlandia seed is Hiram's plan verbatim. These tests pin the
 * facts that must never drift: the flights, the five days, the
 * fifteen Fort Wayne spots, the five Elmore Leonard places, the six
 * things to confirm, and the playlist. If Hiram changes the plan,
 * update the seed AND these tests together.
 */
describe("Fortlandia seed", () => {
  it("has the right identity and dates", () => {
    expect(FORTLANDIA_SLUG).toBe("fortlandia");
    expect(FORTLANDIA_INPUT.name).toBe("Fortlandia");
    expect(FORTLANDIA_INPUT.start_date).toBe("2027-04-22");
    expect(FORTLANDIA_INPUT.end_date).toBe("2027-04-26");
    expect(FORTLANDIA_INPUT.status).toBe("planning");
    expect(FORTLANDIA_INPUT.travelers).toContain("Brandon & Melissa O'Larey");
    expect(FORTLANDIA_INPUT.travelers).toContain("Drew & Darcie Kora");
  });

  it("keeps the flights verbatim, including NOT booked", () => {
    const flights = FORTLANDIA_DETAILS.flights ?? [];
    expect(flights).toHaveLength(4);
    expect(flights[0]).toContain("Delta EWR 8:15 PM → DTW 10:20 PM");
    expect(flights[1]).toContain("Delta DTW 5:45 PM → EWR 7:29 PM");
    expect(flights[2]).toContain("$307 per person");
    expect(flights[2]).toContain("Flights not booked");
  });

  it("has five itinerary days with the right titles", () => {
    const days = FORTLANDIA_DETAILS.itinerary ?? [];
    expect(days.map((d) => d.title)).toEqual([
      "The Great Escape",
      "A Little Detroit",
      "A Day with the Friends",
      "Public Talks & Hospitality",
      "One Last Morning",
    ]);
    expect(days[0].day).toBe("Thursday, April 22");
    expect(days[4].day).toBe("Monday, April 26");
    // The Saturday service talks stay TBD, as Hiram wrote them.
    expect(days[2].items.join(" ")).toContain("Times and meeting locations TBD");
    // The Monday options both survive.
    expect(days[4].items.join(" ")).toContain("OPTION A — Ann Arbor");
    expect(days[4].items.join(" ")).toContain("OPTION B — Detroit");
  });

  it("round-trips the itinerary through the editor format", () => {
    const days = FORTLANDIA_DETAILS.itinerary ?? [];
    expect(parseItinerary(unparseItinerary(days))).toEqual(days);
  });

  it("has fifteen Fort Wayne spots, Penny Drip first", () => {
    const places = FORTLANDIA_DETAILS.places ?? [];
    expect(places).toHaveLength(15);
    expect(places[0].name).toBe("Penny Drip");
    expect(places.map((p) => p.name)).toContain("Antwerp Distillery");
    expect(places.map((p) => p.name)).toContain("Draft Taproom & Coffee");
  });

  it("has five Elmore Leonard places", () => {
    const bonus = FORTLANDIA_DETAILS.bonus;
    expect(bonus).toBeDefined();
    expect(bonus?.places).toHaveLength(5);
    expect(bonus?.places.map((p) => p.name)).toContain(
      "John K. King Used & Rare Books",
    );
    expect(bonus?.places.map((p) => p.name)).toContain("Greenwood Cemetery");
    expect(bonus?.reading).toHaveLength(3);
  });

  it("has six things to confirm and five cost lines", () => {
    expect(FORTLANDIA_DETAILS.thingsToConfirm).toHaveLength(6);
    expect(FORTLANDIA_DETAILS.costs).toHaveLength(5);
    expect(FORTLANDIA_DETAILS.costs?.[0]).toEqual({
      label: "Flights",
      value: "$1,228 total / $614 per couple",
    });
    expect(FORTLANDIA_DETAILS.costNote).toContain("Planning allowances only");
  });

  it("keeps the playlist TBD with the three suggested tracks", () => {
    const playlist = FORTLANDIA_DETAILS.playlist;
    expect(playlist?.note).toContain("TBD");
    expect(playlist?.tracks).toEqual([
      "Detroit, Lift Up Your Weary Head! (Sufjan Stevens)",
      "The Tracks of My Tears (The Miracles)",
      "Going to a Town (Rufus Wainwright)",
    ]);
  });

  it("has three accommodations lines", () => {
    expect(FORTLANDIA_DETAILS.accommodations).toHaveLength(3);
  });
});
