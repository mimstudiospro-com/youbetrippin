/**
 * Place search autocomplete via Photon (photon.komoot.io), the free
 * OpenStreetMap geocoder built for type-ahead, with a Nominatim
 * fallback only when Photon errors or finds nothing.
 *
 * Usage-policy respect: callers debounce (400ms in the UI), require
 * >= 3 characters, abort superseded requests, and results are cached
 * per query in a Map so re-typing never re-hits the network. No bulk
 * or background querying. Attribution ("© OpenStreetMap
 * contributors") is shown in the UI next to results.
 */

export interface PlaceSearchResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
  /** Guessed PLACE_CATEGORIES value, when the OSM type maps cleanly. */
  category?: string;
  source: "photon" | "nominatim";
}

export const PLACE_SEARCH_MIN_CHARS = 3;
export const PLACE_SEARCH_DEBOUNCE_MS = 400;

type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  json: () => Promise<unknown>;
}>;

const defaultFetch: FetchFn = (url, init) => fetch(url, init);

/** In-memory result cache, keyed by normalized query. */
const PLACE_SEARCH_CACHE_MAX = 50;

export class PlaceSearchCache {
  private map = new Map<string, PlaceSearchResult[]>();
  get(query: string): PlaceSearchResult[] | undefined {
    return this.map.get(normalizeQuery(query));
  }
  set(query: string, results: PlaceSearchResult[]): void {
    const key = normalizeQuery(query);
    this.map.delete(key);
    this.map.set(key, results);
    // Bounded: a long editing session must not grow this forever.
    while (this.map.size > PLACE_SEARCH_CACHE_MAX) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }
  get size(): number {
    return this.map.size;
  }
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

const CATEGORY_BY_OSM_VALUE: Record<string, string> = {
  restaurant: "food", cafe: "coffee", fast_food: "food", bakery: "food",
  bar: "drink", pub: "drink", biergarten: "drink", nightclub: "drink",
  museum: "sightseeing", attraction: "sightseeing", viewpoint: "sightseeing",
  gallery: "sightseeing", theatre: "sightseeing", cinema: "sightseeing",
  park: "nature", garden: "nature", beach: "nature", peak: "nature",
  hotel: "lodging", hostel: "lodging", guest_house: "lodging", motel: "lodging",
  supermarket: "shopping", mall: "shopping", marketplace: "shopping",
  books: "shopping", clothes: "shopping", gift: "shopping",
};

export function guessPlaceCategory(osmValue?: string, osmKey?: string): string | undefined {
  if (osmValue && CATEGORY_BY_OSM_VALUE[osmValue]) return CATEGORY_BY_OSM_VALUE[osmValue];
  if (osmKey === "shop") return "shopping";
  if (osmKey === "tourism") return "sightseeing";
  if (osmKey === "leisure" || osmKey === "natural") return "nature";
  return undefined;
}

function joinAddress(parts: (string | undefined)[]): string {
  const seen = new Set<string>();
  return parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
    .filter((p) => {
      const k = p.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .join(", ");
}

interface PhotonFeature {
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

/** Parse a Photon GeoJSON response. Exported for tests. */
export function parsePhotonResults(payload: unknown): PlaceSearchResult[] {
  const features = (payload as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const out: PlaceSearchResult[] = [];
  for (const raw of features as PhotonFeature[]) {
    const coords = raw.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lng, lat] = coords as [unknown, unknown];
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      continue;
    }
    const p = raw.properties ?? {};
    const street = joinAddress([
      [str(p["housenumber"]), str(p["street"])].filter(Boolean).join(" ") || undefined,
    ]);
    const name = str(p["name"]) ?? street ?? str(p["city"]);
    if (!name) continue;
    out.push({
      name,
      address: joinAddress([
        name === street ? undefined : street,
        str(p["district"]),
        str(p["city"]) ?? str(p["town"]) ?? str(p["village"]),
        str(p["state"]),
        str(p["postcode"]),
        str(p["country"]),
      ]),
      lat,
      lng,
      category: guessPlaceCategory(str(p["osm_value"]), str(p["osm_key"])),
      source: "photon",
    });
  }
  return out;
}

/** Parse a Nominatim jsonv2 response. Exported for tests. */
export function parseNominatimResults(payload: unknown): PlaceSearchResult[] {
  if (!Array.isArray(payload)) return [];
  const out: PlaceSearchResult[] = [];
  for (const raw of payload as Record<string, unknown>[]) {
    // Number(null) is 0 — a missing coordinate must not become a
    // place at 0,0 in the Atlantic.
    if (typeof raw["lat"] !== "string" && typeof raw["lat"] !== "number") continue;
    if (typeof raw["lon"] !== "string" && typeof raw["lon"] !== "number") continue;
    const lat = Number(raw["lat"]);
    const lng = Number(raw["lon"]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      continue;
    }
    const display = str(raw["display_name"]) ?? "";
    const name = str(raw["name"]) ?? display.split(",")[0]?.trim();
    if (!name) continue;
    out.push({
      name,
      address: display.startsWith(name)
        ? display.slice(name.length).replace(/^,\s*/, "")
        : display,
      lat,
      lng,
      category: guessPlaceCategory(str(raw["type"]), str(raw["class"])),
      source: "nominatim",
    });
  }
  return out;
}

export function photonUrl(query: string): string {
  return `https://photon.komoot.io/api/?q=${encodeURIComponent(query.trim())}&limit=6&lang=en`;
}

export function nominatimUrl(query: string): string {
  return (
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&q=" +
    encodeURIComponent(query.trim())
  );
}

export interface SearchPlacesOptions {
  fetchFn?: FetchFn;
  signal?: AbortSignal;
  cache?: PlaceSearchCache;
}

/**
 * Search places. Returns [] for short queries without any network
 * call. Photon first; Nominatim only as fallback. AbortError from a
 * superseded request propagates so the UI can ignore it; other
 * network failures resolve to [] (manual entry still works).
 */
export async function searchPlaces(
  query: string,
  options: SearchPlacesOptions = {},
): Promise<PlaceSearchResult[]> {
  const normalized = normalizeQuery(query);
  if (normalized.length < PLACE_SEARCH_MIN_CHARS) return [];
  const cached = options.cache?.get(normalized);
  if (cached) return cached;
  const fetchFn = options.fetchFn ?? defaultFetch;

  let results: PlaceSearchResult[] = [];
  // Only a provider that actually answered may populate the cache:
  // caching an offline failure as "no results" would suppress the
  // search for the rest of the session.
  let answered = false;
  try {
    const res = await fetchFn(photonUrl(query), { signal: options.signal });
    if (res.ok) {
      answered = true;
      results = parsePhotonResults(await res.json());
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    results = [];
  }
  if (results.length === 0) {
    try {
      const res = await fetchFn(nominatimUrl(query), { signal: options.signal });
      if (res.ok) {
        answered = true;
        results = parseNominatimResults(await res.json());
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") throw err;
      results = [];
    }
  }
  if (answered) options.cache?.set(normalized, results);
  return results;
}
