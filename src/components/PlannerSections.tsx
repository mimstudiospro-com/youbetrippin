import { useState } from "react";
import {
  budgetSummary,
  checklistProgress,
  directionsUrls,
  expenseBalances,
  filterPlaces,
  formatMoney,
  formatReservationWhen,
  hasCoords,
  mapSearchUrls,
  newId,
  osmEmbedUrl,
  safeHref,
  settleUp,
  sortReservations,
  toggleInterested,
} from "../lib/planner";
import { flightRouteLabel, flightStatusLinks } from "../lib/flights";
import { buildSmartSuggestions } from "../lib/suggestions";
import type {
  PlaceStatus,
  TripCheckItem,
  TripDetails,
  TripExpense,
  TripPlace,
  TripReservation,
  TripRow,
} from "../lib/types";

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-extrabold tracking-tight">{title}</h2>
        {action}
      </div>
      <div className="mt-3 space-y-2 text-sm leading-relaxed text-ink-soft">
        {children}
      </div>
    </section>
  );
}

const chipClass =
  "rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-deep";
const smallBtn =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-panel px-3 py-1 text-center text-xs font-bold hover:border-accent";
const inputClass =
  "min-w-0 max-w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";

function Empty({ text, slug }: { text: string; slug: string }) {
  return (
    <p className="text-ink-faint">
      {text}{" "}
      <a href={`#/trip/${slug}/edit`} className="font-bold text-accent">
        Add in Edit trip →
      </a>
    </p>
  );
}

export type PatchDetails = (patch: Partial<TripDetails>) => void;

/* ---------------- Reservations ---------------- */

export function ReservationsSection({
  reservations,
  slug,
}: {
  reservations: TripReservation[];
  slug: string;
}) {
  const sorted = sortReservations(reservations);
  return (
    <Section title="Reservations">
      {sorted.length === 0 ? (
        <Empty
          slug={slug}
          text="No reservations yet — flights, lodging, car, and activities with confirmation codes live here."
        />
      ) : (
        <ul className="divide-y divide-line">
          {sorted.map((r, i) => (
            <li key={r.id ?? i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
              <span className={`${chipClass} shrink-0`}>{r.type}</span>
              <span className="min-w-0 break-words font-bold text-ink">{r.title}</span>
              {flightRouteLabel(r) && (
                <span className="font-semibold">{flightRouteLabel(r)}</span>
              )}
              {r.when && <span>{formatReservationWhen(r.when)}</span>}
              {r.type === "flight" && r.arriveTime && (
                <span>→ lands {formatReservationWhen(r.arriveTime)}</span>
              )}
              {r.confirmation && (
                <span className="break-all font-mono text-xs font-bold">#{r.confirmation}</span>
              )}
              {typeof r.cost === "number" && <span>{formatMoney(r.cost)}</span>}
              {safeHref(r.link) && (
                <a href={safeHref(r.link) ?? undefined} target="_blank" rel="noreferrer" className="break-all font-bold text-accent">
                  Manage ↗
                </a>
              )}
              {r.note && <span className="w-full break-words text-ink-faint">{r.note}</span>}
              {r.type === "flight" && (
                <span className="no-print flex w-full flex-wrap items-center gap-2">
                  {flightStatusLinks(r).map((link) => (
                    <a
                      key={link.label}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className={smallBtn}
                    >
                      {link.label} ↗
                    </a>
                  ))}
                  <span className="text-xs text-ink-faint">
                    Manual lookup links — the app has no live flight status.
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ---------------- Places wishlist + votes ---------------- */

export function PlacesSection({
  places,
  allPlaces,
  slug,
  onPatch,
}: {
  /** Places after the page-level search filter. */
  places: TripPlace[];
  /** Full list, so vote patches never drop filtered-out places. */
  allPlaces: TripPlace[];
  slug: string;
  onPatch: PatchDetails;
}) {
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<PlaceStatus | "all">("all");
  const [myName, setMyName] = useState(() => {
    try {
      return localStorage.getItem("youbetrippin:name") ?? "";
    } catch {
      return "";
    }
  });
  const categories = [...new Set(allPlaces.map((p) => p.category).filter(Boolean))] as string[];
  const visible = filterPlaces(places, { category, status });

  function vote(place: TripPlace) {
    const name = myName.trim();
    if (!name) return;
    try {
      localStorage.setItem("youbetrippin:name", name);
    } catch {
      // best-effort
    }
    onPatch({
      places: allPlaces.map((p) => (p === place ? toggleInterested(p, name) : p)),
    });
  }

  return (
    <Section title="Places wishlist">
      {allPlaces.length === 0 ? (
        <Empty slug={slug} text="No places yet — build the wishlist of spots to check out." />
      ) : (
        <>
          <div className="no-print flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={inputClass}
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value as PlaceStatus | "all")}
              className={inputClass}
            >
              <option value="all">Want + visited</option>
              <option value="want">Want to go</option>
              <option value="visited">Visited</option>
            </select>
            <input
              aria-label="Your name for votes"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="Your name (for votes)"
              className={`${inputClass} min-w-0 flex-1 sm:flex-none sm:w-44`}
            />
            <span className="text-xs text-ink-faint">
              {visible.length} of {allPlaces.length} places
            </span>
          </div>
          {visible.length === 0 && <p className="text-ink-faint">No places match those filters.</p>}
          <ul className="space-y-3">
            {visible.map((place, i) => {
              const urls = directionsUrls(place);
              const mine =
                myName.trim() &&
                (place.interested ?? []).some(
                  (n) => n.toLowerCase() === myName.trim().toLowerCase(),
                );
              return (
                <li key={place.id ?? `${place.name}-${i}`} className="rounded-xl bg-panel-2/60 p-3">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words font-bold text-ink">{place.name}</span>
                    {place.category && <span className={chipClass}>{place.category}</span>}
                    <span className={chipClass}>
                      {(place.status ?? "want") === "visited" ? "visited ✓" : "want to go"}
                    </span>
                    {safeHref(place.link) && (
                      <a href={safeHref(place.link) ?? undefined} target="_blank" rel="noreferrer" className="break-all font-bold text-accent">
                        Website ↗
                      </a>
                    )}
                  </div>
                  {place.address && (
                    <p className="mt-1 break-words text-ink-faint">{place.address}</p>
                  )}
                  {place.note && <p className="mt-1 break-words">{place.note}</p>}
                  <div className="no-print mt-2 flex flex-wrap items-center gap-2">
                    <a href={urls.google} target="_blank" rel="noreferrer" className={smallBtn}>
                      Google directions
                    </a>
                    <a href={urls.apple} target="_blank" rel="noreferrer" className={smallBtn}>
                      Apple directions
                    </a>
                    <a href={urls.osm} target="_blank" rel="noreferrer" className={smallBtn}>
                      OpenStreetMap
                    </a>
                    <button
                      type="button"
                      onClick={() => vote(place)}
                      disabled={!myName.trim()}
                      title={myName.trim() ? "Toggle your interest" : "Enter your name above first"}
                      className={`${smallBtn} disabled:opacity-50 ${mine ? "border-accent bg-accent-soft" : ""}`}
                    >
                      {mine ? "★ You're interested" : "☆ I'm interested"}
                    </button>
                    {(place.interested ?? []).length > 0 && (
                      <span className="min-w-0 break-words text-xs font-semibold">
                        {(place.interested ?? []).join(", ")}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Section>
  );
}

/* ---------------- Map pins ---------------- */

export function MapSection({ places, slug }: { places: TripPlace[]; slug: string }) {
  const [search, setSearch] = useState("");
  const pinned = places.filter(hasCoords);
  const embed = osmEmbedUrl(places);
  const searchUrls = mapSearchUrls(search);
  return (
    <Section title="Map">
      {embed ? (
        <>
          <iframe
            title="Trip map (OpenStreetMap)"
            src={embed}
            className="h-80 w-full rounded-xl border border-line"
            loading="lazy"
          />
          <ul className="space-y-1">
            {pinned.map((p, i) => (
              <li key={p.id ?? i} className="min-w-0 break-words">
                <span aria-hidden="true">📍 </span>
                <a
                  href={directionsUrls(p).osm}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-accent"
                >
                  {p.name}
                </a>{" "}
                <span className="text-ink-faint">
                  {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-faint">
            Map © OpenStreetMap contributors. The embed shows one marker; every pin is
            listed above with its own link.
          </p>
        </>
      ) : (
        <p className="text-ink-faint">
          No map pins yet. In{" "}
          <a href={`#/trip/${slug}/edit`} className="font-bold text-accent">
            Edit trip
          </a>
          , add latitude/longitude to a place (right-click a spot in Google Maps or
          OpenStreetMap to copy its coordinates) and it will appear here.
        </p>
      )}
      <div className="no-print flex flex-wrap items-center gap-2 pt-1">
        <input
          aria-label="Search for a place on the map"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search the map for a place…"
          className={`${inputClass} min-w-0 flex-[1_1_13rem]`}
        />
        <a
          href={searchUrls.google}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!search.trim()}
          className={`${smallBtn} ${!search.trim() ? "pointer-events-none opacity-50" : ""}`}
        >
          Search Google Maps
        </a>
        <a
          href={searchUrls.osm}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!search.trim()}
          className={`${smallBtn} ${!search.trim() ? "pointer-events-none opacity-50" : ""}`}
        >
          Search OpenStreetMap
        </a>
      </div>
    </Section>
  );
}

/* ---------------- Budget & split ---------------- */

export function BudgetSection({
  expenses,
  budgetTotal,
  slug,
}: {
  expenses: TripExpense[];
  budgetTotal?: number;
  slug: string;
}) {
  const summary = budgetSummary(expenses, budgetTotal);
  const balances = expenseBalances(expenses);
  const settlements = settleUp(balances);
  const maxCat = Math.max(1, ...summary.byCategory.map((c) => c.total));
  return (
    <Section title="Budget & expenses">
      {expenses.length === 0 && summary.budget === null ? (
        <Empty
          slug={slug}
          text="No expenses tracked yet — set a budget and log who paid for what to split costs fairly."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span>
              Spent <strong className="text-ink">{formatMoney(summary.spent)}</strong>
            </span>
            {summary.budget !== null && (
              <>
                <span>
                  Budget <strong className="text-ink">{formatMoney(summary.budget)}</strong>
                </span>
                <span>
                  Remaining{" "}
                  <strong className={(summary.remaining ?? 0) < 0 ? "text-red-700" : "text-teal"}>
                    {formatMoney(summary.remaining ?? 0)}
                  </strong>
                </span>
              </>
            )}
          </div>
          {summary.budget !== null && summary.budget > 0 && (
            <div className="h-2.5 overflow-hidden rounded-full bg-panel-2" aria-hidden="true">
              <div
                className={`h-full rounded-full ${summary.spent > summary.budget ? "bg-red-500" : "bg-accent"}`}
                style={{ width: `${Math.min(100, (summary.spent / summary.budget) * 100)}%` }}
              />
            </div>
          )}
          {summary.byCategory.length > 0 && (
            <ul className="space-y-1.5">
              {summary.byCategory.map((c) => (
                <li key={c.category} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 break-words font-semibold capitalize sm:w-28 sm:flex-none">{c.category}</span>
                  <span className="order-3 h-2 basis-full overflow-hidden rounded-full bg-panel-2 sm:order-none sm:min-w-0 sm:flex-1 sm:basis-auto" aria-hidden="true">
                    <span
                      className="block h-full rounded-full bg-teal"
                      style={{ width: `${(c.total / maxCat) * 100}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-right tabular-nums sm:w-24">{formatMoney(c.total)}</span>
                </li>
              ))}
            </ul>
          )}
          {expenses.length > 0 && (
            <ul className="divide-y divide-line">
              {expenses.map((e, i) => (
                <li key={e.id ?? i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                  <span className="min-w-0 flex-1 break-words font-bold text-ink">{e.label}</span>
                  <span className="shrink-0 tabular-nums">{formatMoney(e.amount)}</span>
                  {e.category && <span className={chipClass}>{e.category}</span>}
                  {e.date && <span className="text-ink-faint">{e.date}</span>}
                  {e.paidBy && (
                    <span className="w-full min-w-0 break-words text-ink-faint sm:w-auto">
                      paid by {e.paidBy}
                      {(e.splitWith ?? []).length > 0
                        ? ` · split ${(e.splitWith ?? []).join(", ")}`
                        : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {balances.size > 0 && (
            <div>
              <h3 className="font-extrabold text-ink">Balances</h3>
              <ul className="mt-1 space-y-0.5">
                {[...balances.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, amount]) => (
                    <li key={name} className="break-words">
                      {name}:{" "}
                      <strong className={amount < 0 ? "text-red-700" : "text-teal"}>
                        {amount >= 0 ? `is owed ${formatMoney(amount)}` : `owes ${formatMoney(-amount)}`}
                      </strong>
                    </li>
                  ))}
              </ul>
              {settlements.length > 0 && (
                <>
                  <h3 className="mt-3 font-extrabold text-ink">Settle up</h3>
                  <ul className="mt-1 space-y-0.5">
                    {settlements.map((s, i) => (
                      <li key={i} className="break-words">
                        {s.from} pays {s.to}{" "}
                        <strong className="text-ink">{formatMoney(s.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </>
      )}
    </Section>
  );
}

/* ---------------- Checklists ---------------- */

export function ChecklistSection({
  title,
  items,
  slug,
  onChange,
  emptyText,
}: {
  title: string;
  items: TripCheckItem[];
  slug: string;
  onChange: (items: TripCheckItem[]) => void;
  emptyText: string;
}) {
  const [draft, setDraft] = useState("");
  const progress = checklistProgress(items);
  return (
    <Section
      title={title}
      action={
        items.length > 0 ? (
          <span className={chipClass}>
            {progress.done}/{progress.total} · {progress.percent}%
          </span>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <Empty slug={slug} text={emptyText} />
      ) : (
        <>
          <div className="h-2.5 overflow-hidden rounded-full bg-panel-2" aria-hidden="true">
            <div
              className="h-full rounded-full bg-teal transition-all"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <ul className="space-y-1.5">
            {items.map((item, i) => (
              <li key={item.id ?? i} className="flex flex-wrap items-start gap-x-2.5 gap-y-1">
                <input
                  type="checkbox"
                  checked={Boolean(item.done)}
                  onChange={() =>
                    onChange(items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)))
                  }
                  aria-label={`Mark ${item.label} ${item.done ? "not done" : "done"}`}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#0f766e]"
                />
                <span className={`min-w-0 flex-1 break-words ${item.done ? "text-ink-faint line-through" : "text-ink"}`}>
                  {item.label}
                </span>
                {item.category && <span className={chipClass}>{item.category}</span>}
                {item.assignee && <span className="break-words text-xs text-ink-faint">({item.assignee})</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      <form
        className="no-print flex items-stretch gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const label = draft.trim();
          if (!label) return;
          onChange([...items, { id: newId(), label, done: false }]);
          setDraft("");
        }}
      >
        <input
          aria-label={`Add to ${title}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Add to ${title.toLowerCase()}…`}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" className={smallBtn}>
          Add
        </button>
      </form>
    </Section>
  );
}

/* ---------------- Links ---------------- */

export function LinksSection({
  links,
  notes,
  slug,
}: {
  links: { title: string; url: string; note?: string }[];
  notes: string[];
  slug: string;
}) {
  return (
    <Section title="Notes & links">
      {links.length === 0 && notes.length === 0 ? (
        <Empty slug={slug} text="No notes or saved links yet." />
      ) : (
        <>
          {links.length > 0 && (
            <ul className="space-y-1.5">
              {links.map((link, i) => (
                <li key={i} className="min-w-0 break-words">
                  {safeHref(link.url) ? (
                    <a
                      href={safeHref(link.url) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="break-all font-bold text-accent"
                    >
                      {link.title || link.url} ↗
                    </a>
                  ) : (
                    <span className="break-all font-bold">
                      {link.title || link.url}
                    </span>
                  )}
                  {link.note && <span> — {link.note}</span>}
                </li>
              ))}
            </ul>
          )}
          {notes.map((line, i) => (
            <p key={i} className="break-words">{line}</p>
          ))}
        </>
      )}
    </Section>
  );
}

/* ---------------- Smart suggestions (rule-based, not AI) ---------------- */

export function SuggestionsSection({ trip }: { trip: TripRow }) {
  const suggestions = buildSmartSuggestions(trip);
  if (suggestions.length === 0) return null;
  return (
    <Section title="Smart suggestions">
      <p className="text-ink-faint">
        Rule-based checks over this trip&apos;s own data — not AI. Fix the
        gaps in{" "}
        <a href={`#/trip/${trip.slug}/edit`} className="font-bold text-accent">
          Edit trip
        </a>
        .
      </p>
      <ul className="space-y-2.5">
        {suggestions.map((suggestion) => (
          <li key={suggestion.id} className="flex min-w-0 items-start gap-2.5">
            <span className={`${chipClass} mt-0.5 shrink-0 capitalize`}>
              {suggestion.kind}
            </span>
            <span className="min-w-0 break-words">
              <strong className="text-ink">{suggestion.title}.</strong>{" "}
              {suggestion.detail}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
