import { describe, expect, it } from "vitest";
import { FORTLANDIA_DETAILS } from "../lib/seed";
import {
  itineraryDayNumber,
  joinItineraryItem,
  splitItineraryItem,
} from "../lib/itinerary";

/**
 * The timeline only re-presents the seed's itinerary lines, so these
 * tests pin that the split is lossless: every line rejoins to the
 * original, the timed lines get a time chip, and the open questions
 * stay plain. If Hiram changes the plan, update the seed AND these
 * tests together.
 */
describe("itinerary timeline helpers", () => {
  it("splits a timed line into its time and its event", () => {
    expect(
      splitItineraryItem("3:45 PM (tentative) — Leave Bethel together."),
    ).toEqual({
      label: "3:45 PM (tentative)",
      text: "Leave Bethel together.",
    });
    expect(splitItineraryItem("Morning — Breakfast with our hosts.")).toEqual({
      label: "Morning",
      text: "Breakfast with our hosts.",
    });
    expect(splitItineraryItem("OPTION A — Ann Arbor (my pick)")).toEqual({
      label: "OPTION A",
      text: "Ann Arbor (my pick)",
    });
    expect(
      splitItineraryItem("11:30 PM–midnight — Check into two rooms."),
    ).toEqual({
      label: "11:30 PM–midnight",
      text: "Check into two rooms.",
    });
  });

  it("leaves a line without a time as plain event text", () => {
    expect(splitItineraryItem("Anthology?")).toEqual({
      label: null,
      text: "Anthology?",
    });
    expect(splitItineraryItem("Mudgie's Delli?")).toEqual({
      label: null,
      text: "Mudgie's Delli?",
    });
  });

  it("rejoins every Fortlandia itinerary line to the original — nothing is dropped or changed", () => {
    const days = FORTLANDIA_DETAILS.itinerary ?? [];
    expect(days).toHaveLength(5);
    for (const day of days) {
      for (const item of day.items) {
        // The seed uses legacy string items throughout.
        if (typeof item !== "string") throw new Error("seed item not a string");
        expect(joinItineraryItem(splitItineraryItem(item))).toBe(item);
      }
    }
  });

  it("labels every timed line and leaves the open questions plain", () => {
    const days = FORTLANDIA_DETAILS.itinerary ?? [];
    const all = days.flatMap((d) => d.items).filter((i): i is string => typeof i === "string");
    expect(all).toHaveLength(37);
    const labeled = all.filter(
      (item) => splitItineraryItem(item).label !== null,
    );
    const unlabeled = all.filter(
      (item) => splitItineraryItem(item).label === null,
    );
    expect(labeled).toHaveLength(33);
    expect(unlabeled).toEqual([
      "Anthology?",
      "Madcap?",
      "The Congregation?",
      "Mudgie's Delli?",
    ]);
  });

  it("numbers the five days 22–26 from their dates", () => {
    const days = FORTLANDIA_DETAILS.itinerary ?? [];
    expect(days.map((d, i) => itineraryDayNumber(d.day, i + 1))).toEqual([
      22, 23, 24, 25, 26,
    ]);
    expect(itineraryDayNumber("Some day", 3)).toBe(3);
  });
});
