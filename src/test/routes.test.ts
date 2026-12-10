import { describe, expect, it } from "vitest";
import { parseHash } from "../lib/routes";

describe("parseHash", () => {
  it("parses the home route", () => {
    expect(parseHash("#/")).toEqual({ view: "home" });
    expect(parseHash("#")).toEqual({ view: "home" });
    expect(parseHash("")).toEqual({ view: "home" });
  });

  it("parses signin, trips, and admin", () => {
    expect(parseHash("#/signin")).toEqual({ view: "signin" });
    expect(parseHash("#/trips")).toEqual({ view: "trips" });
    expect(parseHash("#/admin")).toEqual({ view: "admin" });
    expect(parseHash("#/privacy")).toEqual({ view: "privacy" });
    expect(parseHash("#/terms")).toEqual({ view: "terms" });
  });

  it("parses trip detail and edit routes", () => {
    expect(parseHash("#/trip/fortlandia")).toEqual({
      view: "trip",
      slug: "fortlandia",
    });
    expect(parseHash("#/trip/fortlandia/edit")).toEqual({
      view: "trip-edit",
      slug: "fortlandia",
    });
    expect(parseHash("#/trip/new")).toEqual({ view: "trip-new" });
  });

  it("falls back to home for unknown routes", () => {
    expect(parseHash("#/nope")).toEqual({ view: "home" });
    expect(parseHash("#/trip")).toEqual({ view: "home" });
    expect(parseHash("#/trip/UPPER")).toEqual({ view: "home" });
  });
});
