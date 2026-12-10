/**
 * Flight reservation helpers: extract airline / flight number /
 * airports from free text, and build MANUAL status-lookup links
 * (Google Flights, FlightAware, the airline's own site).
 *
 * Honest limit: these are just pre-filled links for a human to open.
 * The app has no live flight-status feed and never claims one.
 */
import type { TripReservation } from "./types";

export interface FlightFields {
  airline?: string;
  flightNumber?: string;
  departAirport?: string;
  arriveAirport?: string;
}

/** Airline name -> IATA code + flight-status/manage URL (public pages). */
export const AIRLINES: Record<string, { code: string; statusUrl: string }> = {
  delta: { code: "DL", statusUrl: "https://www.delta.com/flight-status/search" },
  united: { code: "UA", statusUrl: "https://www.united.com/en/us/flight-status" },
  american: { code: "AA", statusUrl: "https://www.aa.com/travelInformation/flights/status" },
  southwest: { code: "WN", statusUrl: "https://www.southwest.com/air/flight-status/" },
  jetblue: { code: "B6", statusUrl: "https://www.jetblue.com/flight-status-and-notifications" },
  alaska: { code: "AS", statusUrl: "https://www.alaskaair.com/status" },
  spirit: { code: "NK", statusUrl: "https://www.spirit.com/flight-status" },
  frontier: { code: "F9", statusUrl: "https://www.flyfrontier.com/flight-status/" },
  hawaiian: { code: "HA", statusUrl: "https://www.hawaiianairlines.com/flight-status" },
  "air canada": { code: "AC", statusUrl: "https://www.aircanada.com/ca/en/aco/home/fly/flight-information/flight-status-results.html" },
  british: { code: "BA", statusUrl: "https://www.britishairways.com/travel/flightstatus/public/en_us" },
  lufthansa: { code: "LH", statusUrl: "https://www.lufthansa.com/us/en/flight-status" },
};

const CODE_TO_NAME = new Map(
  Object.entries(AIRLINES).map(([name, a]) => [a.code, name]),
);

/** "delta air lines" / "DL" -> canonical display name, when known. */
export function canonicalAirline(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().toLowerCase().replace(/\s+(air ?lines?|airways)$/, "");
  if (AIRLINES[clean]) return titleCase(clean);
  const byCode = CODE_TO_NAME.get(raw.trim().toUpperCase());
  return byCode ? titleCase(byCode) : raw.trim();
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** IATA code for an airline name or code, when known. */
export function airlineCode(airline?: string): string | undefined {
  if (!airline) return undefined;
  const clean = airline.trim().toLowerCase().replace(/\s+(air ?lines?|airways)$/, "");
  if (AIRLINES[clean]) return AIRLINES[clean].code;
  const upper = airline.trim().toUpperCase();
  return CODE_TO_NAME.has(upper) ? upper : undefined;
}

/** "DL 1234" / "dl1234" -> "DL1234"; bare numbers stay bare. */
export function normalizeFlightNumber(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().toUpperCase().replace(/[\s-]+/g, "");
  return clean || undefined;
}

/**
 * Extract flight fields from confirmation text or a title like
 * "Delta EWR → DTW" / "Flight DL 1234 from EWR to DTW".
 * Conservative: airport codes must be uppercase 3-letter tokens in a
 * route pattern, so ordinary words are not mistaken for airports.
 */
export function extractFlightFields(text: string): FlightFields {
  const fields: FlightFields = {};

  const airlineNames = Object.keys(AIRLINES).join("|");
  const namedFlight = new RegExp(
    `\\b(${airlineNames})(?:\\s+air\\s?lines?|\\s+airways)?\\s*(?:flight\\s*)?#?\\s*(\\d{1,4})\\b`,
    "i",
  ).exec(text);
  const codedFlight = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/.exec(text);
  if (namedFlight) {
    fields.airline = canonicalAirline(namedFlight[1]);
    const code = airlineCode(namedFlight[1]);
    fields.flightNumber = normalizeFlightNumber(
      code ? `${code}${namedFlight[2]}` : namedFlight[2],
    );
  } else if (codedFlight && CODE_TO_NAME.has(codedFlight[1])) {
    fields.airline = canonicalAirline(codedFlight[1]);
    fields.flightNumber = normalizeFlightNumber(`${codedFlight[1]}${codedFlight[2]}`);
  } else {
    const named = new RegExp(`\\b(${airlineNames})\\b`, "i").exec(text);
    if (named) fields.airline = canonicalAirline(named[1]);
    const bare = /\bflight\s*#?\s*(\d{1,4})\b/i.exec(text);
    if (bare) {
      const code = airlineCode(fields.airline);
      fields.flightNumber = normalizeFlightNumber(
        code ? `${code}${bare[1]}` : bare[1],
      );
    }
  }

  const route =
    /\b([A-Z]{3})\s*(?:→|->|–|—|-|\bto\b)\s*([A-Z]{3})\b/.exec(text) ??
    /\bfrom\s+([A-Z]{3})\b[^.]{0,60}?\bto\s+([A-Z]{3})\b/.exec(text);
  if (route && route[1] !== route[2]) {
    fields.departAirport = route[1];
    fields.arriveAirport = route[2];
  } else {
    const from = /\b(?:departs?|departing|from)\s+(?:[A-Za-z ]{0,30}?\()?([A-Z]{3})\)?\b/.exec(text);
    if (from) fields.departAirport = from[1];
    const to = /\b(?:arrives?|arriving|lands?|to)\s+(?:[A-Za-z ]{0,30}?\()?([A-Z]{3})\)?\b/.exec(text);
    if (to && to[1] !== fields.departAirport) fields.arriveAirport = to[1];
  }
  return fields;
}

export interface FlightStatusLink {
  label: string;
  url: string;
}

/**
 * Manual lookup links for a flight reservation. Empty for non-flight
 * reservations. Labeled as lookups, never as live status.
 */
export function flightStatusLinks(reservation: TripReservation): FlightStatusLink[] {
  if (reservation.type !== "flight") return [];
  const fromTitle = extractFlightFields(reservation.title);
  const airline = reservation.airline ?? fromTitle.airline;
  const flightNumber = normalizeFlightNumber(
    reservation.flightNumber ?? fromTitle.flightNumber,
  );
  const depart = reservation.departAirport ?? fromTitle.departAirport;
  const arrive = reservation.arriveAirport ?? fromTitle.arriveAirport;
  const date = (reservation.departTime ?? reservation.when ?? "").slice(0, 10);

  const links: FlightStatusLink[] = [];
  const query = [
    airline,
    flightNumber && !flightNumber.startsWith(airlineCode(airline) ?? "\0")
      ? flightNumber
      : flightNumber,
    depart && arrive ? `${depart} to ${arrive}` : depart ?? arrive,
    date,
    "flight status",
  ]
    .filter(Boolean)
    .join(" ");
  links.push({
    label: "Google Flights lookup",
    url: `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}`,
  });
  if (flightNumber && /^[A-Z0-9]{2}\d+$/.test(flightNumber)) {
    links.push({
      label: "FlightAware lookup",
      url: `https://www.flightaware.com/live/flight/${flightNumber}`,
    });
  } else {
    links.push({
      label: "FlightAware lookup",
      url: `https://www.flightaware.com/live/findflight?origin=${encodeURIComponent(depart ?? "")}&destination=${encodeURIComponent(arrive ?? "")}`,
    });
  }
  const key = (airline ?? "").trim().toLowerCase().replace(/\s+(air ?lines?|airways)$/, "");
  const known = AIRLINES[key] ?? (airlineCode(airline)
    ? AIRLINES[CODE_TO_NAME.get(airlineCode(airline)!) ?? ""]
    : undefined);
  if (known) {
    links.push({ label: `${canonicalAirline(airline)} status page`, url: known.statusUrl });
  } else if (airline) {
    links.push({
      label: `${airline} status search`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`${airline} flight status ${flightNumber ?? ""}`)}`,
    });
  }
  return links;
}

/** "DL1234 · EWR → DTW" style route label, or "" when unknown. */
export function flightRouteLabel(reservation: TripReservation): string {
  if (reservation.type !== "flight") return "";
  const fromTitle = extractFlightFields(reservation.title);
  const parts = [
    normalizeFlightNumber(reservation.flightNumber ?? fromTitle.flightNumber),
    (reservation.departAirport ?? fromTitle.departAirport) &&
    (reservation.arriveAirport ?? fromTitle.arriveAirport)
      ? `${reservation.departAirport ?? fromTitle.departAirport} → ${reservation.arriveAirport ?? fromTitle.arriveAirport}`
      : undefined,
  ].filter(Boolean);
  return parts.join(" · ");
}
