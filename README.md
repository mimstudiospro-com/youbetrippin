# YouBeTrippin

Plan trips together. A passcode-gated trip-planning platform at
[youbetrippin.mimstudiospro.com](https://youbetrippin.mimstudiospro.com).

## How it works

1. **Welcome page** — explains what the site is.
2. **Sign in** — one shared passcode for the group. The first time
   the site runs, the admin sets the passcode in the site itself.
3. **Build trips** — anyone signed in can add a trip and fill in the
   plan (flights, days, costs, places, playlist). Everyone sees the
   same trips, because trips live in Supabase, not on one phone.
4. **Admin area** — change the passcode, and manage the admins list
   (the record of who Hiram has designated as admins).

## Trip planner features

Each trip (all stored in the existing `details` JSONB — no schema
migration) supports: day-by-day itinerary with times/categories/done
checks and reordering; a places wishlist with categories, want/visited
status, interested-name votes, Google/Apple/OpenStreetMap directions,
and an OpenStreetMap pin map for places with coordinates; reservations
(flight/lodging/car/activity) sorted upcoming-first; a budget and
expense tracker with per-person balances and settle-up; packing and
to-do checklists with assignees and progress; notes and saved links;
search within the trip; print, JSON export, calendar (.ics) export,
and copy-summary; starter packing/itinerary templates; paste-to-import
for confirmation text and place lists (parsed on-device into drafts);
and offline reading of the last-viewed trip plus a PWA app shell.

Deliberately not included (need accounts/keys or a backend): email
import, live flight status, booking/price alerts, public
guides/community, AI features, native apps, and a place-search API —
manual entry plus map search links cover place lookup instead.

First trip: **Fortlandia** — April 22–26, 2027, Fort Wayne and Detroit
with Brandon & Melissa O'Larey and Drew & Darcie Kora. The plan is
transcribed verbatim from Hiram's trip plan; TBDs stay TBD and nothing
is invented.

## Honest limits

The passcode is a **soft gate, not real security**. Only the SHA-256
hash of the passcode is stored (never the passcode itself), but that
hash is readable by anyone who can query the settings table, and a
short or guessable passcode can be brute-forced offline from it. It
keeps casual visitors out. Don't put anything sensitive in a trip.

## Setup (parent runs these)

1. **SQL** — run `supabase/schema.sql` once in the MAIN mimstudiospro
   project's SQL editor. It creates `youbetrippin_trips` and
   `youbetrippin_settings`, enables RLS (anon read/write — see the
   honest limit above), and seeds the initial passcode hash, the
   admins list (`["Hiram"]`), and the Fortlandia trip. Safe to re-run.
   The Fortlandia seed JSON is generated from `src/lib/seed.ts` with
   `node scripts/seed-sql.mjs` — edit the seed there, regenerate, and
   paste the output into `schema.sql` at the marker.
2. **GitHub secrets** — set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (main project, public-safe values)
   as repo secrets so the Pages build can connect.
3. **DNS** — add the CNAME `youbetrippin` → `mimstudiospro.github.io`
   (Squarespace). The repo already ships `public/CNAME` with
   `youbetrippin.mimstudiospro.com`.

## Develop

```bash
npm install
npm test        # vitest
npm run build   # tsc + vite build
npm run dev     # local dev server
```

Deploys to GitHub Pages on every push to `main`
(`.github/workflows/deploy.yml`).
