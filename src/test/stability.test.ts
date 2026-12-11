import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseSupabaseEnv } from "../lib/supabase";
import { checkPasscode, fetchAdmins, fetchPasscodeHash } from "../lib/settings";
import { sha256Hex } from "../lib/passcode";
import { formatDateRange, normalizeTrip, sanitizeDetails, slugify } from "../lib/trips";
import { FORTLANDIA_DETAILS } from "../lib/seed";
import { parseCachedTrip, safeHref } from "../lib/planner";
import {
  PlaceSearchCache,
  parseNominatimResults,
  parsePhotonResults,
  searchPlaces,
} from "../lib/placeSearch";

function settingsClient(result: {
  data: unknown;
  error: { message: string } | null;
}): SupabaseClient {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => result }),
      }),
    }),
  } as unknown as SupabaseClient;
}

describe("passcode settings: failure is not first-run setup", () => {
  it("returns null only when no passcode row exists", async () => {
    await expect(
      fetchPasscodeHash(settingsClient({ data: null, error: null })),
    ).resolves.toBeNull();
  });

  it("throws on a failed fetch instead of offering setup", async () => {
    await expect(
      fetchPasscodeHash(
        settingsClient({ data: null, error: { message: "offline" } }),
      ),
    ).rejects.toThrow(/Couldn't reach/);
    await expect(
      checkPasscode(
        "whatever",
        settingsClient({ data: null, error: { message: "offline" } }),
      ),
    ).rejects.toThrow(/Couldn't reach/);
  });

  it("throws on a corrupted stored hash", async () => {
    await expect(
      fetchPasscodeHash(
        settingsClient({ data: { value: "not-a-hash" }, error: null }),
      ),
    ).rejects.toThrow(/unreadable/);
  });

  it("still verifies the real passcode", async () => {
    const hash = await sha256Hex("group-code");
    const client = settingsClient({ data: { value: hash }, error: null });
    await expect(checkPasscode("group-code", client)).resolves.toBe(true);
    await expect(checkPasscode("wrong", client)).resolves.toBe(false);
  });

  it("fetchAdmins throws on failure instead of defaulting", async () => {
    await expect(
      fetchAdmins(settingsClient({ data: null, error: { message: "x" } })),
    ).rejects.toThrow(/Couldn't load the admins/);
    await expect(
      fetchAdmins(settingsClient({ data: null, error: null })),
    ).resolves.toEqual(["Hiram"]);
  });
});

describe("corrupted trip data degrades instead of crashing", () => {
  it("sanitizes wrong-shape details and keeps unknown keys", () => {
    const trip = normalizeTrip({
      id: "1",
      slug: "fortlandia",
      name: "Fortlandia",
      start_date: "not-a-date",
      end_date: "2027-04-26",
      travelers: 42,
      status: "planning",
      details: {
        itinerary: "oops",
        places: { name: "x" },
        flights: ["ok", 7, null],
        expenses: [{ label: "a", amount: "lots" }, { label: "b", amount: 5 }],
        budgetTotal: Number.NaN,
        futureKey: { keep: true },
      },
      created_at: "",
      updated_at: "",
    });
    expect(trip.start_date).toBeNull();
    expect(trip.travelers).toBe("");
    expect(trip.details.itinerary).toBeUndefined();
    expect(trip.details.places).toBeUndefined();
    expect(trip.details.flights).toEqual(["ok"]);
    expect(trip.details.expenses).toHaveLength(1);
    expect(trip.details.budgetTotal).toBeUndefined();
    expect(trip.details["futureKey"]).toEqual({ keep: true });
  });

  it("rejects corrupted offline cache entries", () => {
    expect(parseCachedTrip("{not json")).toBeNull();
    expect(parseCachedTrip(JSON.stringify({ trip: { slug: "" }, savedAt: "x" }))).toBeNull();
    const cached = parseCachedTrip(
      JSON.stringify({
        trip: {
          id: "1",
          slug: "fortlandia",
          name: "Fortlandia",
          details: { itinerary: "oops", notes: ["kept"] },
        },
        savedAt: new Date().toISOString(),
      }),
    );
    expect(cached?.trip.details.itinerary).toBeUndefined();
    expect(cached?.trip.details.notes).toEqual(["kept"]);
  });
});

describe("Fortlandia data preservation", () => {
  it("sanitizeDetails round-trips the seeded Fortlandia details exactly", () => {
    expect(sanitizeDetails(FORTLANDIA_DETAILS)).toEqual(FORTLANDIA_DETAILS);
  });
});

describe("small guards", () => {
  it("slugify never ends on a hyphen after the 80-char cut", () => {
    expect(slugify(`${"a".repeat(79)} bbbb`)).toBe("a".repeat(79));
  });

  it("formatDateRange survives invalid dates", () => {
    expect(formatDateRange("garbage", null)).toBe("");
    expect(formatDateRange("2027-04-22", "garbage")).toBe("Apr 22, 2027");
  });

  it("safeHref only allows http(s)/mailto", () => {
    expect(safeHref("https://example.com/x")).toBe("https://example.com/x");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    expect(safeHref("just words")).toBeNull();
    expect(safeHref(undefined)).toBeNull();
  });

  it("parseSupabaseEnv rejects malformed/placeholder/secret values", () => {
    expect(parseSupabaseEnv("nope", "sb_publishable_x")).toBeNull();
    expect(
      parseSupabaseEnv("https://x.supabase.co", "sb_publishable_your_key_here"),
    ).toBeNull();
    expect(parseSupabaseEnv("https://x.supabase.co", "sb_secret_x")).toBeNull();
    expect(
      parseSupabaseEnv('"https://x.supabase.co"', '"sb_publishable_x"'),
    ).toEqual({ url: "https://x.supabase.co", key: "sb_publishable_x" });
  });
});

describe("place search failure handling", () => {
  it("does not cache an offline failure as no-results", async () => {
    const cache = new PlaceSearchCache();
    const failing = async () => {
      throw new Error("offline");
    };
    await expect(
      searchPlaces("penny drip", { fetchFn: failing, cache }),
    ).resolves.toEqual([]);
    expect(cache.size).toBe(0);
  });

  it("drops missing/out-of-range coordinates", () => {
    expect(
      parseNominatimResults([{ lat: null, lon: null, display_name: "X" }]),
    ).toEqual([]);
    expect(
      parsePhotonResults({
        features: [
          {
            geometry: { coordinates: [Number.NaN, 41] },
            properties: { name: "X" },
          },
        ],
      }),
    ).toEqual([]);
  });
});
