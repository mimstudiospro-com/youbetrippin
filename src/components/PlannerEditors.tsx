import { useEffect, useRef, useState } from "react";
import {
  EXPENSE_CATEGORIES,
  ITINERARY_CATEGORIES,
  ITINERARY_TEMPLATES,
  PLACE_CATEGORIES,
  RESERVATION_TYPES,
  addStarterPacking,
  asItineraryItem,
  checklistProgress,
  moveItem,
  newId,
  parsePlaceList,
} from "../lib/planner";
import { parseImportFile, parsePastedImport } from "../lib/importer";
import type { ImportResult } from "../lib/importer";
import {
  PLACE_SEARCH_DEBOUNCE_MS,
  PLACE_SEARCH_MIN_CHARS,
  PlaceSearchCache,
  searchPlaces,
} from "../lib/placeSearch";
import type { PlaceSearchResult } from "../lib/placeSearch";
import type {
  TripCheckItem,
  TripDay,
  TripExpense,
  TripItineraryItem,
  TripLink,
  TripPlace,
  TripReservation,
} from "../lib/types";

// No w-full here: every call site states its own width (w-full, w-40,
// flex-1, …) so the two never fight over the same property.
const inputClass =
  "min-w-0 max-w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const smallBtn =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-panel px-3 py-1.5 text-center text-xs font-bold hover:border-accent disabled:opacity-40";
const rowClass = "rounded-2xl border border-line bg-panel-2/50 p-3 space-y-2";

export function EditorBlock({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="max-w-full break-words text-base font-extrabold">{title}</legend>
      {hint && <p className="-mt-2 text-xs text-ink-faint">{hint}</p>}
      {children}
    </fieldset>
  );
}

function RowButtons({
  onUp,
  onDown,
  onRemove,
  upDisabled,
  downDisabled,
  label,
}: {
  onUp?: () => void;
  onDown?: () => void;
  onRemove: () => void;
  upDisabled?: boolean;
  downDisabled?: boolean;
  label: string;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      {onUp && (
        <button type="button" aria-label={`Move ${label} up`} disabled={upDisabled} onClick={onUp} className={smallBtn}>
          ↑
        </button>
      )}
      {onDown && (
        <button type="button" aria-label={`Move ${label} down`} disabled={downDisabled} onClick={onDown} className={smallBtn}>
          ↓
        </button>
      )}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className={`${smallBtn} border-red-200 text-red-700`}
      >
        Remove
      </button>
    </div>
  );
}

/* ---------------- Itinerary ---------------- */

export function ItineraryEditor({
  days,
  onChange,
}: {
  days: TripDay[];
  onChange: (days: TripDay[]) => void;
}) {
  const [template, setTemplate] = useState(ITINERARY_TEMPLATES[0].name);
  const patchDay = (i: number, patch: Partial<TripDay>) =>
    onChange(days.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const patchItem = (dayIndex: number, itemIndex: number, patch: Partial<TripItineraryItem>) => {
    const day = days[dayIndex];
    const items = day.items.map((entry, j) =>
      j === itemIndex ? { ...asItineraryItem(entry), ...patch } : entry,
    );
    patchDay(dayIndex, { items });
  };

  return (
    <EditorBlock
      title="Itinerary"
      hint="Day by day, with times. Older plain-text items become structured the first time you edit them; untouched items keep their exact wording."
    >
      {days.map((day, dayIndex) => (
        <div key={dayIndex} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <input
              aria-label="Day label"
              value={day.day}
              onChange={(e) => patchDay(dayIndex, { day: e.target.value })}
              placeholder="Thursday, April 22"
              className={`${inputClass} min-w-0 flex-[1_1_10rem] font-bold`}
            />
            <input
              aria-label="Day title"
              value={day.title}
              onChange={(e) => patchDay(dayIndex, { title: e.target.value })}
              placeholder="Day title"
              className={`${inputClass} min-w-0 flex-[1_1_10rem]`}
            />
            <input
              aria-label="Day date"
              type="date"
              value={day.date ?? ""}
              onChange={(e) => patchDay(dayIndex, { date: e.target.value || undefined })}
              className={`${inputClass} w-40`}
            />
            <RowButtons
              label="day"
              upDisabled={dayIndex === 0}
              downDisabled={dayIndex === days.length - 1}
              onUp={() => onChange(moveItem(days, dayIndex, -1))}
              onDown={() => onChange(moveItem(days, dayIndex, 1))}
              onRemove={() => onChange(days.filter((_, j) => j !== dayIndex))}
            />
          </div>
          {day.items.map((entry, itemIndex) => {
            const item = asItineraryItem(entry);
            return (
              <div key={item.id ?? itemIndex} className="flex flex-wrap items-start gap-2 pl-2">
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={Boolean(item.done)}
                  onChange={() => patchItem(dayIndex, itemIndex, { done: !item.done })}
                  className="mt-3 h-4 w-4 shrink-0 accent-[#0f766e]"
                />
                <input
                  aria-label="Time"
                  value={item.time ?? ""}
                  onChange={(e) => patchItem(dayIndex, itemIndex, { time: e.target.value || undefined })}
                  placeholder="9:00 AM"
                  className={`${inputClass} w-28`}
                />
                <input
                  aria-label="What"
                  value={item.title}
                  onChange={(e) => patchItem(dayIndex, itemIndex, { title: e.target.value })}
                  placeholder="What's happening"
                  className={`${inputClass} min-w-0 flex-[1_1_12rem]`}
                />
                <select
                  aria-label="Category"
                  value={item.category ?? ""}
                  onChange={(e) => patchItem(dayIndex, itemIndex, { category: e.target.value || undefined })}
                  className={`${inputClass} w-32`}
                >
                  <option value="">Category…</option>
                  {ITINERARY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <RowButtons
                  label="item"
                  upDisabled={itemIndex === 0}
                  downDisabled={itemIndex === day.items.length - 1}
                  onUp={() => patchDay(dayIndex, { items: moveItem(day.items, itemIndex, -1) })}
                  onDown={() => patchDay(dayIndex, { items: moveItem(day.items, itemIndex, 1) })}
                  onRemove={() =>
                    patchDay(dayIndex, { items: day.items.filter((_, j) => j !== itemIndex) })
                  }
                />
                <input
                  aria-label="Note"
                  value={item.note ?? ""}
                  onChange={(e) => patchItem(dayIndex, itemIndex, { note: e.target.value || undefined })}
                  placeholder="Note (optional)"
                  className={`${inputClass} ml-6 min-w-0 flex-[1_1_12rem]`}
                />
              </div>
            );
          })}
          <button
            type="button"
            className={smallBtn}
            onClick={() =>
              patchDay(dayIndex, {
                items: [...day.items, { id: newId(), time: "", title: "" }],
              })
            }
          >
            + Add item
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={smallBtn}
          onClick={() => onChange([...days, { day: `Day ${days.length + 1}`, title: "", items: [] }])}
        >
          + Add day
        </button>
        <select
          aria-label="Itinerary template"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          className={`${inputClass} w-52`}
        >
          {ITINERARY_TEMPLATES.map((t) => (
            <option key={t.name} value={t.name}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={smallBtn}
          onClick={() => {
            const found = ITINERARY_TEMPLATES.find((t) => t.name === template);
            if (!found) return;
            const copies = found.days.map((d) => ({
              ...d,
              items: d.items.map((item) =>
                typeof item === "string" ? item : { ...item, id: newId() },
              ),
            }));
            onChange([...days, ...copies]);
          }}
        >
          Add template days
        </button>
      </div>
    </EditorBlock>
  );
}

/* ---------------- Places ---------------- */

/** Coordinate input keeping raw text locally so "-" and "." can be
 * typed on the way to a negative/decimal value. */
function CoordInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  placeholder: string;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        onChange(e.target.value.trim() && Number.isFinite(n) ? n : undefined);
      }}
      placeholder={placeholder}
      className={`${inputClass} w-32`}
    />
  );
}


/** Photon (OpenStreetMap) autocomplete: debounced, cached, abortable. */
function PlaceSearchAdd({ onAdd }: { onAdd: (place: TripPlace) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const cacheRef = useRef(new PlaceSearchCache());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < PLACE_SEARCH_MIN_CHARS) {
      abortRef.current?.abort();
      setResults([]);
      setSearching(false);
      setFailed(false);
      return;
    }
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSearching(true);
      setFailed(false);
      void searchPlaces(q, { signal: controller.signal, cache: cacheRef.current })
        .then((found) => {
          if (!controller.signal.aborted) setResults(found);
        })
        .catch((err: unknown) => {
          if ((err as { name?: string })?.name !== "AbortError") {
            setResults([]);
            setFailed(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, PLACE_SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query]);

  return (
    <div className="space-y-1.5">
      <input
        aria-label="Search for a place to add"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search for a place to add (name, café, museum…)"
        className={`${inputClass} w-full`}
      />
      {searching && <p className="text-xs text-ink-faint">Searching…</p>}
      {failed && (
        <p className="text-xs font-semibold text-red-700">
          Place search didn&apos;t answer — add the place manually below.
        </p>
      )}
      {results.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
          {results.map((result, i) => (
            <li key={`${result.name}-${result.lat}-${result.lng}-${i}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-panel-2/60"
                onClick={() => {
                  onAdd({
                    id: newId(),
                    name: result.name,
                    note: "",
                    address: result.address || undefined,
                    category: result.category,
                    lat: result.lat,
                    lng: result.lng,
                    status: "want",
                  });
                  setQuery("");
                  setResults([]);
                }}
              >
                <span className="block break-words text-sm font-bold text-ink">{result.name}</span>
                {result.address && (
                  <span className="block break-words text-xs text-ink-faint">{result.address}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-faint">
        Place search © OpenStreetMap contributors, via Photon. Picking a
        result fills name, address, and map coordinates.
      </p>
    </div>
  );
}

export function PlacesEditor({
  places,
  onChange,
}: {
  places: TripPlace[];
  onChange: (places: TripPlace[]) => void;
}) {
  const patch = (i: number, p: Partial<TripPlace>) =>
    onChange(places.map((place, j) => (j === i ? { ...place, ...p } : place)));
  return (
    <EditorBlock
      title="Places wishlist"
      hint="Search to add with address + map pin, or add manually with category, link, and optional latitude/longitude."
    >
      <PlaceSearchAdd onAdd={(place) => onChange([...places, place])} />
      {places.map((place, i) => (
        <div key={place.id ?? i} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <input
              aria-label="Place name"
              value={place.name}
              onChange={(e) => patch(i, { name: e.target.value })}
              placeholder="Place name"
              className={`${inputClass} min-w-0 flex-[1_1_11rem] font-bold`}
            />
            <select
              aria-label="Category"
              value={place.category ?? ""}
              onChange={(e) => patch(i, { category: e.target.value || undefined })}
              className={`${inputClass} w-36`}
            >
              <option value="">Category…</option>
              {PLACE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Status"
              value={place.status ?? "want"}
              onChange={(e) => patch(i, { status: e.target.value as TripPlace["status"] })}
              className={`${inputClass} w-32`}
            >
              <option value="want">Want to go</option>
              <option value="visited">Visited</option>
            </select>
            <RowButtons
              label="place"
              upDisabled={i === 0}
              downDisabled={i === places.length - 1}
              onUp={() => onChange(moveItem(places, i, -1))}
              onDown={() => onChange(moveItem(places, i, 1))}
              onRemove={() => onChange(places.filter((_, j) => j !== i))}
            />
          </div>
          <input
            aria-label="Note"
            value={place.note}
            onChange={(e) => patch(i, { note: e.target.value })}
            placeholder="Why it's on the list"
            className={`${inputClass} w-full`}
          />
          <input
            aria-label="Address"
            value={place.address ?? ""}
            onChange={(e) => patch(i, { address: e.target.value || undefined })}
            placeholder="Address (filled by place search)"
            className={`${inputClass} w-full`}
          />
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Link"
              value={place.link ?? ""}
              onChange={(e) => patch(i, { link: e.target.value || undefined })}
              placeholder="https://…"
              className={`${inputClass} min-w-0 flex-[1_1_12rem]`}
            />
            <CoordInput
              label="Latitude"
              value={place.lat}
              onChange={(lat) => patch(i, { lat })}
              placeholder="Latitude"
            />
            <CoordInput
              label="Longitude"
              value={place.lng}
              onChange={(lng) => patch(i, { lng })}
              placeholder="Longitude"
            />
          </div>
          {(place.interested ?? []).length > 0 && (
            <p className="break-words text-xs text-ink-faint">
              Interested: {(place.interested ?? []).join(", ")}
            </p>
          )}
        </div>
      ))}
      <button
        type="button"
        className={smallBtn}
        onClick={() => onChange([...places, { id: newId(), name: "", note: "", status: "want" }])}
      >
        + Add place
      </button>
    </EditorBlock>
  );
}

/* ---------------- Budget / expenses ---------------- */

/** Split-names input keeping raw text locally so commas can be typed;
 * syncs when the value changes from outside (e.g. "everyone" button). */
function SplitWithInput({
  value,
  onChange,
}: {
  value: string[];
  onChange: (names: string[]) => void;
}) {
  const joined = value.join(", ");
  const [text, setText] = useState(joined);
  const [lastJoined, setLastJoined] = useState(joined);
  if (joined !== lastJoined) {
    setLastJoined(joined);
    // Only overwrite the text when the change didn't come from typing.
    const typed = text
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean)
      .join(", ");
    if (typed !== joined) setText(joined);
  }
  return (
    <input
      aria-label="Split with"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean),
        );
      }}
      placeholder="Split with (names, comma-separated)"
      className={`${inputClass} min-w-0 flex-[1_1_14rem]`}
    />
  );
}

export function ExpensesEditor({
  expenses,
  budgetTotal,
  onChange,
  onBudgetChange,
  travelerNames,
}: {
  expenses: TripExpense[];
  budgetTotal: string;
  onChange: (expenses: TripExpense[]) => void;
  onBudgetChange: (value: string) => void;
  travelerNames: string[];
}) {
  const patch = (i: number, p: Partial<TripExpense>) =>
    onChange(expenses.map((e, j) => (j === i ? { ...e, ...p } : e)));
  return (
    <EditorBlock
      title="Budget & expenses"
      hint="Who paid, and who shares each cost (comma-separated names). Leave the split empty if the payer covers it alone."
    >
      <label className="block w-full max-w-52">
        <span className="text-sm font-bold">Total budget ($)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={budgetTotal}
          onChange={(e) => onBudgetChange(e.target.value)}
          placeholder="e.g. 2000"
          className={`${inputClass} mt-1 w-full`}
        />
      </label>
      {travelerNames.length > 0 && (
        <p className="break-words text-xs text-ink-faint">Travelers: {travelerNames.join(", ")}</p>
      )}
      {expenses.map((expense, i) => (
        <div key={expense.id ?? i} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <input
              aria-label="Expense label"
              value={expense.label}
              onChange={(e) => patch(i, { label: e.target.value })}
              placeholder="Flights, dinner, fuel…"
              className={`${inputClass} min-w-0 flex-[1_1_11rem] font-bold`}
            />
            <input
              aria-label="Amount"
              type="number"
              min="0"
              step="0.01"
              value={expense.amount || ""}
              onChange={(e) => patch(i, { amount: Number(e.target.value) || 0 })}
              placeholder="$"
              className={`${inputClass} w-28 shrink-0`}
            />
            <select
              aria-label="Category"
              value={expense.category ?? ""}
              onChange={(e) => patch(i, { category: e.target.value || undefined })}
              className={`${inputClass} w-36`}
            >
              <option value="">Category…</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              aria-label="Date"
              type="date"
              value={expense.date ?? ""}
              onChange={(e) => patch(i, { date: e.target.value || undefined })}
              className={`${inputClass} w-full sm:w-40`}
            />
            <RowButtons
              label="expense"
              onRemove={() => onChange(expenses.filter((_, j) => j !== i))}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Paid by"
              value={expense.paidBy ?? ""}
              onChange={(e) => patch(i, { paidBy: e.target.value || undefined })}
              placeholder="Paid by"
              className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-40`}
            />
            <SplitWithInput
              value={expense.splitWith ?? []}
              onChange={(splitWith) => patch(i, { splitWith })}
            />
            {travelerNames.length > 0 && (
              <button
                type="button"
                className={smallBtn}
                onClick={() => patch(i, { splitWith: travelerNames })}
              >
                Split with everyone
              </button>
            )}
          </div>
        </div>
      ))}
      <button
        type="button"
        className={smallBtn}
        onClick={() => onChange([...expenses, { id: newId(), label: "", amount: 0 }])}
      >
        + Add expense
      </button>
    </EditorBlock>
  );
}

/* ---------------- Checklists ---------------- */

export function ChecklistEditor({
  title,
  items,
  onChange,
  starterButton,
}: {
  title: string;
  items: TripCheckItem[];
  onChange: (items: TripCheckItem[]) => void;
  starterButton?: boolean;
}) {
  const progress = checklistProgress(items);
  const patch = (i: number, p: Partial<TripCheckItem>) =>
    onChange(items.map((item, j) => (j === i ? { ...item, ...p } : item)));
  return (
    <EditorBlock
      title={`${title}${items.length > 0 ? ` — ${progress.done}/${progress.total} (${progress.percent}%)` : ""}`}
    >
      {items.map((item, i) => (
        <div key={item.id ?? i} className="flex flex-wrap items-center gap-2">
          <input
            type="checkbox"
            aria-label="Done"
            checked={Boolean(item.done)}
            onChange={() => patch(i, { done: !item.done })}
            className="h-4 w-4 shrink-0 accent-[#0f766e]"
          />
          <input
            aria-label="Item"
            value={item.label}
            onChange={(e) => patch(i, { label: e.target.value })}
            placeholder="Item"
            className={`${inputClass} min-w-0 flex-[1_1_11rem]`}
          />
          <input
            aria-label="Assignee"
            value={item.assignee ?? ""}
            onChange={(e) => patch(i, { assignee: e.target.value || undefined })}
            placeholder="Who"
            className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-32`}
          />
          <input
            aria-label="Category"
            value={item.category ?? ""}
            onChange={(e) => patch(i, { category: e.target.value || undefined })}
            placeholder="Category"
            className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-32`}
          />
          <RowButtons
            label="checklist item"
            upDisabled={i === 0}
            downDisabled={i === items.length - 1}
            onUp={() => onChange(moveItem(items, i, -1))}
            onDown={() => onChange(moveItem(items, i, 1))}
            onRemove={() => onChange(items.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={smallBtn}
          onClick={() => onChange([...items, { id: newId(), label: "", done: false }])}
        >
          + Add item
        </button>
        {starterButton && (
          <button type="button" className={smallBtn} onClick={() => onChange(addStarterPacking(items))}>
            Add starter packing list
          </button>
        )}
      </div>
    </EditorBlock>
  );
}

/* ---------------- Reservations ---------------- */

export function ReservationsEditor({
  reservations,
  onChange,
}: {
  reservations: TripReservation[];
  onChange: (reservations: TripReservation[]) => void;
}) {
  const patch = (i: number, p: Partial<TripReservation>) =>
    onChange(reservations.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <EditorBlock title="Reservations" hint="Flights, lodging, car, activities — with confirmation codes.">
      {reservations.map((r, i) => (
        <div key={r.id ?? i} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <select
              aria-label="Type"
              value={r.type}
              onChange={(e) => patch(i, { type: e.target.value as TripReservation["type"] })}
              className={`${inputClass} w-32 capitalize`}
            >
              {RESERVATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              aria-label="Title"
              value={r.title}
              onChange={(e) => patch(i, { title: e.target.value })}
              placeholder="Delta EWR → DTW"
              className={`${inputClass} min-w-0 flex-[1_1_12rem] font-bold`}
            />
            <input
              aria-label="Date and time"
              type="datetime-local"
              value={r.when?.includes("T") ? r.when : r.when ? `${r.when}T12:00` : ""}
              onChange={(e) => patch(i, { when: e.target.value || undefined })}
              className={`${inputClass} w-full sm:w-56`}
            />
            <RowButtons
              label="reservation"
              onRemove={() => onChange(reservations.filter((_, j) => j !== i))}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Confirmation code"
              value={r.confirmation ?? ""}
              onChange={(e) => patch(i, { confirmation: e.target.value || undefined })}
              placeholder="Confirmation code"
              className={`${inputClass} w-44`}
            />
            <input
              aria-label="Cost"
              type="number"
              min="0"
              step="0.01"
              value={r.cost ?? ""}
              onChange={(e) =>
                patch(i, { cost: e.target.value ? Number(e.target.value) : undefined })
              }
              placeholder="Cost $"
              className={`${inputClass} w-28`}
            />
            <input
              aria-label="Link"
              value={r.link ?? ""}
              onChange={(e) => patch(i, { link: e.target.value || undefined })}
              placeholder="https://… (manage booking)"
              className={`${inputClass} min-w-0 flex-[1_1_12rem]`}
            />
          </div>
          {r.type === "flight" && (
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Airline"
                value={r.airline ?? ""}
                onChange={(e) => patch(i, { airline: e.target.value || undefined })}
                placeholder="Airline (Delta)"
                className={`${inputClass} w-36`}
              />
              <input
                aria-label="Flight number"
                value={r.flightNumber ?? ""}
                onChange={(e) =>
                  patch(i, { flightNumber: e.target.value || undefined })
                }
                placeholder="Flight # (DL1234)"
                className={`${inputClass} w-36`}
              />
              <input
                aria-label="Depart airport"
                value={r.departAirport ?? ""}
                onChange={(e) =>
                  patch(i, {
                    departAirport: e.target.value.toUpperCase() || undefined,
                  })
                }
                placeholder="From (EWR)"
                maxLength={3}
                className={`${inputClass} w-28 uppercase`}
              />
              <input
                aria-label="Arrive airport"
                value={r.arriveAirport ?? ""}
                onChange={(e) =>
                  patch(i, {
                    arriveAirport: e.target.value.toUpperCase() || undefined,
                  })
                }
                placeholder="To (DTW)"
                maxLength={3}
                className={`${inputClass} w-28 uppercase`}
              />
              <label className="min-w-0 flex-1 text-xs font-bold text-ink-faint sm:flex-none">
                Departs
                <input
                  aria-label="Departure time"
                  type="datetime-local"
                  value={r.departTime ?? ""}
                  onChange={(e) =>
                    patch(i, {
                      departTime: e.target.value || undefined,
                      when: e.target.value || r.when,
                    })
                  }
                  className={`${inputClass} mt-0.5 w-full sm:w-56`}
                />
              </label>
              <label className="min-w-0 flex-1 text-xs font-bold text-ink-faint sm:flex-none">
                Arrives
                <input
                  aria-label="Arrival time"
                  type="datetime-local"
                  value={r.arriveTime ?? ""}
                  onChange={(e) =>
                    patch(i, { arriveTime: e.target.value || undefined })
                  }
                  className={`${inputClass} mt-0.5 w-full sm:w-56`}
                />
              </label>
              <p className="w-full text-xs text-ink-faint">
                Flight status is manual lookup links (Google Flights,
                FlightAware, airline) on the trip page — no live status
                in the app.
              </p>
            </div>
          )}
          <input
            aria-label="Note"
            value={r.note ?? ""}
            onChange={(e) => patch(i, { note: e.target.value || undefined })}
            placeholder="Note"
            className={`${inputClass} w-full`}
          />
        </div>
      ))}
      <button
        type="button"
        className={smallBtn}
        onClick={() => onChange([...reservations, { id: newId(), type: "other", title: "" }])}
      >
        + Add reservation
      </button>
    </EditorBlock>
  );
}

/* ---------------- Links ---------------- */

export function LinksEditor({
  links,
  onChange,
}: {
  links: TripLink[];
  onChange: (links: TripLink[]) => void;
}) {
  const patch = (i: number, p: Partial<TripLink>) =>
    onChange(links.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <EditorBlock title="Links">
      {links.map((link, i) => (
        <div key={link.id ?? i} className="flex flex-wrap items-start gap-2">
          <input
            aria-label="Link title"
            value={link.title}
            onChange={(e) => patch(i, { title: e.target.value })}
            placeholder="Title"
            className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-44`}
          />
          <input
            aria-label="URL"
            value={link.url}
            onChange={(e) => patch(i, { url: e.target.value })}
            placeholder="https://…"
            className={`${inputClass} min-w-0 flex-[1_1_13rem]`}
          />
          <input
            aria-label="Note"
            value={link.note ?? ""}
            onChange={(e) => patch(i, { note: e.target.value || undefined })}
            placeholder="Note"
            className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-44`}
          />
          <RowButtons label="link" onRemove={() => onChange(links.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button
        type="button"
        className={smallBtn}
        onClick={() => onChange([...links, { id: newId(), title: "", url: "" }])}
      >
        + Add link
      </button>
    </EditorBlock>
  );
}

/* ---------------- Paste-to-import ---------------- */

export function PasteImport({
  onReservation,
  onPlaces,
  onImport,
}: {
  onReservation: (reservation: TripReservation) => void;
  onPlaces: (places: TripPlace[]) => void;
  /** Full import (reservations + itinerary days) from paste/file. */
  onImport?: (result: ImportResult) => void;
}) {
  const [confirmationText, setConfirmationText] = useState("");
  const [placesText, setPlacesText] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function applyImport(result: ImportResult) {
    if (onImport) {
      onImport(result);
    } else {
      result.reservations.forEach(onReservation);
    }
    const days = result.itinerary.length;
    setMessage(
      result.reservations.length === 0 && days === 0
        ? `Nothing importable found in that ${result.source}.`
        : `Imported from ${result.source}: ${result.reservations.length} reservation draft${result.reservations.length === 1 ? "" : "s"}` +
            (days > 0 ? ` and ${days} itinerary day${days === 1 ? "" : "s"}` : "") +
            " — review below before saving.",
    );
  }

  return (
    <EditorBlock
      title="Import"
      hint="Paste a confirmation (several separated by ---), or import a .ics calendar / .eml email file. Everything is parsed on this device into drafts below for you to review before saving — nothing is uploaded."
    >
      <textarea
        aria-label="Paste confirmation text"
        rows={5}
        value={confirmationText}
        onChange={(e) => setConfirmationText(e.target.value)}
        placeholder="Paste a flight/hotel/car confirmation…"
        className={`${inputClass} w-full`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={smallBtn}
          disabled={!confirmationText.trim()}
          onClick={() => {
            applyImport(parsePastedImport(confirmationText));
            setConfirmationText("");
          }}
        >
          Parse into drafts
        </button>
        <label className={`${smallBtn} cursor-pointer`}>
          Import .ics / .eml file
          <input
            type="file"
            accept=".ics,.eml,.txt,text/calendar,message/rfc822,text/plain"
            className="hidden"
            aria-label="Import a calendar or email file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void file
                .text()
                .then((text) => applyImport(parseImportFile(file.name, text)))
                .catch(() =>
                  setMessage("Couldn't read that file — try pasting its text instead."),
                );
            }}
          />
        </label>
      </div>
      <textarea
        aria-label="Paste place list"
        rows={4}
        value={placesText}
        onChange={(e) => setPlacesText(e.target.value)}
        placeholder={"Paste places, one per line:\nPenny Drip — espresso martinis\nDetroit Institute of Arts"}
        className={`${inputClass} w-full`}
      />
      <div>
        <button
          type="button"
          className={smallBtn}
          disabled={!placesText.trim()}
          onClick={() => {
            const parsed = parsePlaceList(placesText);
            onPlaces(parsed);
            setPlacesText("");
            setMessage(
              parsed.length > 0
                ? `Added ${parsed.length} place${parsed.length === 1 ? "" : "s"} to the wishlist below.`
                : "No places found in that text.",
            );
          }}
        >
          Add places to wishlist
        </button>
      </div>
      {message && <p className="text-sm font-semibold text-teal">{message}</p>}
    </EditorBlock>
  );
}
