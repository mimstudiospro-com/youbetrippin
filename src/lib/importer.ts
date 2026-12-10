/**
 * Client-side import: pasted confirmation text (one or several),
 * .ics calendar files, and .eml email files — all parsed on-device
 * into draft reservations + itinerary days for review in the editor.
 * Nothing is uploaded anywhere.
 */
import { newId, parseConfirmation } from "./planner";
import type { TripDay, TripReservation } from "./types";

export interface ImportResult {
  reservations: TripReservation[];
  itinerary: TripDay[];
  /** Human-readable source label, e.g. "calendar file (3 events)". */
  source: string;
}

const EMPTY = (source: string): ImportResult => ({
  reservations: [],
  itinerary: [],
  source,
});

/* ---------------- Paste (improved) ---------------- */

/**
 * Parse pasted text into one or more reservation drafts. Multiple
 * confirmations separated by a line of --- / === become separate
 * drafts; pasted .ics content is detected and routed to parseIcs.
 */
export function parsePastedImport(text: string): ImportResult {
  const clean = text.trim();
  if (!clean) return EMPTY("paste");
  if (/BEGIN:VCALENDAR/i.test(clean)) return parseIcs(clean);
  if (/^(from|subject|mime-version|content-type):/im.test(clean) && /\n\n/.test(clean)) {
    return parseEml(clean);
  }
  const blocks = clean
    .split(/\n\s*(?:-{3,}|={3,})\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length >= 10);
  const parts = blocks.length > 1 ? blocks : [clean];
  return {
    reservations: parts.map((part) => parseConfirmation(part)),
    itinerary: [],
    source: parts.length > 1 ? `paste (${parts.length} confirmations)` : "paste",
  };
}

/* ---------------- .ics ---------------- */

function unfoldIcs(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(" ") || raw.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += raw.slice(1);
    } else {
      lines.push(raw);
    }
  }
  return lines;
}

function icsUnescape(text: string): string {
  return text
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * ICS datetime -> { date: "YYYY-MM-DD", time?: "H:MM AM", iso }.
 * Floating times keep their wall-clock values; Z times convert to
 * local wall-clock. All-day (VALUE=DATE) has no time.
 */
export function parseIcsDateTime(
  value: string,
): { date: string; time?: string; iso: string } | null {
  const v = value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateOnly) {
    const date = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    return { date, iso: date };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) return null;
  let [, y, mo, da, h, mi] = m;
  if (m[7] === "Z") {
    const utc = new Date(Date.UTC(+y, +mo - 1, +da, +h, +mi, +(m[6] ?? 0)));
    y = String(utc.getFullYear());
    mo = pad2(utc.getMonth() + 1);
    da = pad2(utc.getDate());
    h = pad2(utc.getHours());
    mi = pad2(utc.getMinutes());
  }
  const hour = Number(h);
  const meridiem = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const date = `${y}-${mo}-${da}`;
  return {
    date,
    time: `${hour12}:${mi} ${meridiem}`,
    iso: `${date}T${h}:${mi}`,
  };
}

interface IcsEvent {
  summary: string;
  start?: { date: string; time?: string; iso: string };
  end?: { date: string; time?: string; iso: string };
  location?: string;
  description?: string;
}

/** Parse a .ics calendar into reservation drafts + grouped itinerary days. */
export function parseIcs(text: string): ImportResult {
  const events: IcsEvent[] = [];
  let current: Record<string, string> | null = null;
  for (const line of unfoldIcs(text)) {
    const upper = line.toUpperCase();
    if (upper.startsWith("BEGIN:VEVENT")) {
      current = {};
      continue;
    }
    if (upper.startsWith("END:VEVENT")) {
      if (current) {
        const summary = icsUnescape(current["SUMMARY"] ?? "Calendar event");
        events.push({
          summary,
          start: current["DTSTART"] ? parseIcsDateTime(current["DTSTART"]) ?? undefined : undefined,
          end: current["DTEND"] ? parseIcsDateTime(current["DTEND"]) ?? undefined : undefined,
          location: current["LOCATION"] ? icsUnescape(current["LOCATION"]) : undefined,
          description: current["DESCRIPTION"]
            ? icsUnescape(current["DESCRIPTION"])
            : undefined,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const name = line.slice(0, colon).split(";")[0].toUpperCase();
    current[name] = line.slice(colon + 1);
  }
  if (events.length === 0) return EMPTY("calendar file (no events found)");

  const reservations: TripReservation[] = [];
  const daysByDate = new Map<string, TripDay>();
  for (const event of events) {
    // Reuse the confirmation parser for type/confirmation/flight fields,
    // then override title/when with the calendar's exact values.
    const draft = parseConfirmation(
      [event.summary, event.location ?? "", event.description ?? ""]
        .filter(Boolean)
        .join("\n"),
    );
    reservations.push({
      ...draft,
      title: event.summary.slice(0, 90),
      when: event.start?.iso ?? draft.when,
      departTime: draft.type === "flight" ? event.start?.iso ?? draft.departTime : undefined,
      arriveTime: draft.type === "flight" ? event.end?.iso ?? draft.arriveTime : undefined,
      note: [event.location, event.description].filter(Boolean).join(" — ").slice(0, 500) || undefined,
    });
    if (event.start) {
      const dayLabel = new Date(`${event.start.date}T12:00:00`).toLocaleDateString(
        "en-US",
        { weekday: "long", month: "long", day: "numeric" },
      );
      const day = daysByDate.get(event.start.date) ?? {
        day: dayLabel,
        title: "",
        date: event.start.date,
        items: [],
      };
      day.items.push({
        id: newId(),
        time: event.start.time,
        title: event.summary,
        note: event.location,
      });
      daysByDate.set(event.start.date, day);
    }
  }
  return {
    reservations,
    itinerary: [...daysByDate.values()].sort((a, b) =>
      (a.date ?? "").localeCompare(b.date ?? ""),
    ),
    source: `calendar file (${events.length} event${events.length === 1 ? "" : "s"})`,
  };
}

/* ---------------- .eml ---------------- */

function decodeQuotedPrintable(text: string): string {
  const bytes: number[] = [];
  const joined = text.replace(/=\r?\n/g, "");
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(joined.charCodeAt(i) & 0xff);
    }
  }
  return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
}

function decodeBase64(text: string): string {
  try {
    const binary = atob(text.replace(/\s+/g, ""));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

interface EmlPart {
  headers: Record<string, string>;
  body: string;
}

function splitHeaders(raw: string): EmlPart {
  const splitAt = raw.search(/\r?\n\r?\n/);
  const head = splitAt >= 0 ? raw.slice(0, splitAt) : "";
  const body = splitAt >= 0 ? raw.slice(splitAt).replace(/^\r?\n\r?\n/, "") : raw;
  const headers: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line)) {
      const last = Object.keys(headers).pop();
      if (last) headers[last] += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(":");
    if (colon > 0) {
      headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
  }
  return { headers, body };
}

function decodePart(part: EmlPart): string {
  const encoding = (part.headers["content-transfer-encoding"] ?? "").toLowerCase();
  let text = part.body;
  if (encoding.includes("quoted-printable")) text = decodeQuotedPrintable(text);
  else if (encoding.includes("base64")) text = decodeBase64(text);
  if ((part.headers["content-type"] ?? "").toLowerCase().includes("text/html")) {
    text = stripHtml(text);
  }
  return text.trim();
}

/** Extract readable text (subject + best body part) from an .eml file. */
export function emlToText(raw: string): { subject: string; text: string } {
  const top = splitHeaders(raw);
  const subject = (top.headers["subject"] ?? "").replace(/=\?[^?]+\?[BQ]\?[^?]*\?=/gi, "").trim();
  const contentType = top.headers["content-type"] ?? "";
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];

  let plain = "";
  let htmlText = "";
  let calendar = "";
  if (boundary) {
    for (const chunk of top.body.split(`--${boundary}`)) {
      if (!chunk.trim() || chunk.trim() === "--") continue;
      const part = splitHeaders(chunk.replace(/^\r?\n/, ""));
      const type = (part.headers["content-type"] ?? "text/plain").toLowerCase();
      const decoded = decodePart(part);
      if (type.includes("text/calendar") || /BEGIN:VCALENDAR/i.test(decoded)) {
        calendar = decoded;
      } else if (type.includes("text/plain") && !plain) {
        plain = decoded;
      } else if (type.includes("text/html") && !htmlText) {
        htmlText = decoded;
      }
    }
  } else {
    plain = decodePart(top);
    if (/BEGIN:VCALENDAR/i.test(plain)) calendar = plain;
  }
  const body = plain || htmlText;
  return {
    subject,
    text: [subject ? `Subject: ${subject}` : "", calendar, body]
      .filter(Boolean)
      .join("\n"),
  };
}

/** Parse an .eml email file into reservation drafts (+ calendar events if attached). */
export function parseEml(raw: string): ImportResult {
  const { text } = emlToText(raw);
  if (/BEGIN:VCALENDAR/i.test(text)) {
    const fromCalendar = parseIcs(text.slice(text.search(/BEGIN:VCALENDAR/i)));
    if (fromCalendar.reservations.length > 0) {
      return { ...fromCalendar, source: `email file with calendar invite` };
    }
  }
  if (!text.trim()) return EMPTY("email file (no readable text)");
  return {
    reservations: [parseConfirmation(text)],
    itinerary: [],
    source: "email file",
  };
}

/** Dispatch by filename extension, falling back to content sniffing. */
export function parseImportFile(filename: string, text: string): ImportResult {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".ics")) return parseIcs(text);
  if (lower.endsWith(".eml")) return parseEml(text);
  return parsePastedImport(text);
}

/**
 * Merge imported itinerary days into existing ones: same ISO date (or
 * same day label when undated) appends items, deduped by time+title;
 * new days are appended in date order at the end.
 */
export function mergeImportedItinerary(
  existing: TripDay[],
  imported: TripDay[],
): TripDay[] {
  const result = existing.map((day) => ({ ...day, items: [...day.items] }));
  for (const day of imported) {
    const match = result.find((d) =>
      day.date ? d.date === day.date : d.day.toLowerCase() === day.day.toLowerCase(),
    );
    if (!match) {
      result.push({ ...day, items: [...day.items] });
      continue;
    }
    const seen = new Set(
      match.items.map((item) =>
        typeof item === "string"
          ? item.toLowerCase()
          : `${item.time ?? ""}|${item.title}`.toLowerCase(),
      ),
    );
    for (const item of day.items) {
      const key =
        typeof item === "string"
          ? item.toLowerCase()
          : `${item.time ?? ""}|${item.title}`.toLowerCase();
      if (!seen.has(key)) {
        match.items.push(item);
        seen.add(key);
      }
    }
  }
  return result;
}
