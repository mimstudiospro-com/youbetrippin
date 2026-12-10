import { useState } from "react";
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
  parseConfirmation,
  parsePlaceList,
} from "../lib/planner";
import type {
  TripCheckItem,
  TripDay,
  TripExpense,
  TripItineraryItem,
  TripLink,
  TripPlace,
  TripReservation,
} from "../lib/types";

const inputClass =
  "w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const smallBtn =
  "rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-bold hover:border-accent disabled:opacity-40";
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
    <fieldset className="space-y-3">
      <legend className="text-base font-extrabold">{title}</legend>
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
              className={`${inputClass} min-w-40 flex-1 font-bold`}
            />
            <input
              aria-label="Day title"
              value={day.title}
              onChange={(e) => patchDay(dayIndex, { title: e.target.value })}
              placeholder="Day title"
              className={`${inputClass} min-w-40 flex-1`}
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
                  className="mt-2.5 h-4 w-4 shrink-0 accent-[#0f766e]"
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
                  className={`${inputClass} min-w-48 flex-1`}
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
                  className={`${inputClass} ml-6 min-w-48 flex-1`}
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
      hint="Category, link, and optional latitude/longitude for the map (right-click a spot in Google Maps to copy coordinates)."
    >
      {places.map((place, i) => (
        <div key={place.id ?? i} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <input
              aria-label="Place name"
              value={place.name}
              onChange={(e) => patch(i, { name: e.target.value })}
              placeholder="Place name"
              className={`${inputClass} min-w-44 flex-1 font-bold`}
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
            className={inputClass}
          />
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Link"
              value={place.link ?? ""}
              onChange={(e) => patch(i, { link: e.target.value || undefined })}
              placeholder="https://…"
              className={`${inputClass} min-w-48 flex-1`}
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
            <p className="text-xs text-ink-faint">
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
      className={`${inputClass} min-w-56 flex-1`}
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
      <label className="block max-w-52">
        <span className="text-sm font-bold">Total budget ($)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={budgetTotal}
          onChange={(e) => onBudgetChange(e.target.value)}
          placeholder="e.g. 2000"
          className={`${inputClass} mt-1`}
        />
      </label>
      {travelerNames.length > 0 && (
        <p className="text-xs text-ink-faint">Travelers: {travelerNames.join(", ")}</p>
      )}
      {expenses.map((expense, i) => (
        <div key={expense.id ?? i} className={rowClass}>
          <div className="flex flex-wrap items-start gap-2">
            <input
              aria-label="Expense label"
              value={expense.label}
              onChange={(e) => patch(i, { label: e.target.value })}
              placeholder="Flights, dinner, fuel…"
              className={`${inputClass} min-w-44 flex-1 font-bold`}
            />
            <input
              aria-label="Amount"
              type="number"
              min="0"
              step="0.01"
              value={expense.amount || ""}
              onChange={(e) => patch(i, { amount: Number(e.target.value) || 0 })}
              placeholder="$"
              className={`${inputClass} w-28`}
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
              className={`${inputClass} w-40`}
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
              className={`${inputClass} w-40`}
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
            className={`${inputClass} min-w-44 flex-1`}
          />
          <input
            aria-label="Assignee"
            value={item.assignee ?? ""}
            onChange={(e) => patch(i, { assignee: e.target.value || undefined })}
            placeholder="Who"
            className={`${inputClass} w-32`}
          />
          <input
            aria-label="Category"
            value={item.category ?? ""}
            onChange={(e) => patch(i, { category: e.target.value || undefined })}
            placeholder="Category"
            className={`${inputClass} w-32`}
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
              className={`${inputClass} min-w-48 flex-1 font-bold`}
            />
            <input
              aria-label="Date and time"
              type="datetime-local"
              value={r.when?.includes("T") ? r.when : r.when ? `${r.when}T12:00` : ""}
              onChange={(e) => patch(i, { when: e.target.value || undefined })}
              className={`${inputClass} w-56`}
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
              className={`${inputClass} min-w-48 flex-1`}
            />
          </div>
          <input
            aria-label="Note"
            value={r.note ?? ""}
            onChange={(e) => patch(i, { note: e.target.value || undefined })}
            placeholder="Note"
            className={inputClass}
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
            className={`${inputClass} w-44`}
          />
          <input
            aria-label="URL"
            value={link.url}
            onChange={(e) => patch(i, { url: e.target.value })}
            placeholder="https://…"
            className={`${inputClass} min-w-52 flex-1`}
          />
          <input
            aria-label="Note"
            value={link.note ?? ""}
            onChange={(e) => patch(i, { note: e.target.value || undefined })}
            placeholder="Note"
            className={`${inputClass} w-44`}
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
}: {
  onReservation: (reservation: TripReservation) => void;
  onPlaces: (places: TripPlace[]) => void;
}) {
  const [confirmationText, setConfirmationText] = useState("");
  const [placesText, setPlacesText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  return (
    <EditorBlock
      title="Paste to import"
      hint="Paste a confirmation email/text or a list of places. It's parsed on this device into a draft below for you to review before saving — nothing is sent anywhere."
    >
      <textarea
        aria-label="Paste confirmation text"
        rows={5}
        value={confirmationText}
        onChange={(e) => setConfirmationText(e.target.value)}
        placeholder="Paste a flight/hotel/car confirmation…"
        className={inputClass}
      />
      <div>
        <button
          type="button"
          className={smallBtn}
          disabled={!confirmationText.trim()}
          onClick={() => {
            onReservation(parseConfirmation(confirmationText));
            setConfirmationText("");
            setMessage("Draft reservation added below — review it before saving.");
          }}
        >
          Parse into reservation draft
        </button>
      </div>
      <textarea
        aria-label="Paste place list"
        rows={4}
        value={placesText}
        onChange={(e) => setPlacesText(e.target.value)}
        placeholder={"Paste places, one per line:\nPenny Drip — espresso martinis\nDetroit Institute of Arts"}
        className={inputClass}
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
