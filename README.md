# YouBeTrippin

Plan trips together. A passcode-gated trip-planning platform at
[youbetrippin.mimstudiospro.com](https://youbetrippin.mimstudiospro.com).

## How it works

1. **Welcome page** — explains what the site is.
2. **Sign in** — one shared passcode for the group (always works).
   Optionally, sign in with a real account instead/as well:
   email/password or Google on the same main Supabase project as
   mimstudiospro.com. Accounts add trip membership/roles
   (owner/editor/viewer); nobody needs one to use the passcode.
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
and copy-summary; starter packing/itinerary templates; import from
pasted confirmations (several at once, split by `---`), .ics calendar
files, and .eml email files (all parsed on-device into drafts);
place-search autocomplete (Photon/OpenStreetMap, Nominatim fallback,
© OpenStreetMap contributors) filling name/address/coordinates;
flight reservations with airline/number/airports/times plus manual
status-lookup links (Google Flights, FlightAware, airline — no live
status in the app); rule-based "Smart suggestions" (gaps, missing
bookings/budget, open checklists, unvisited places, destination
ideas — explicitly not AI); optional accounts with per-trip
owner/editor/viewer members (invite by email, claimed on first
account sign-in); and offline reading of the last-viewed trip plus a
PWA app shell.

Still not included: live flight status, booking/price alerts, public
guides/community, native apps, and live AI suggestions. An Edge
Function scaffold for AI suggestions exists at
`supabase/functions/youbetrippin-ai-suggest/` but returns HTTP 501
until deployed with an `OPENAI_API_KEY` secret (see below); the UI
does not call it yet and never fakes AI output.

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

### Accounts & members (optional layer)

1. **Members SQL** — run `supabase/members.sql` once in the MAIN
   project's SQL editor (after `schema.sql`). Idempotent. Creates
   `youbetrippin_trip_members` (trip_slug FK, nullable user_id FK to
   auth.users, email, role owner/editor/viewer; unique per trip+email
   and per trip+claimed-user), RLS (members read own rows, owners
   manage their trip, last owner protected), and the claim RPCs
   (`youbetrippin_claim_memberships`,
   `youbetrippin_claim_trip_ownership` for bootstrapping a trip with
   no members yet, e.g. Fortlandia). Until it runs, the app degrades
   gracefully ("members aren't set up yet") and passcode access is
   unaffected. Roles are recorded/shown but do not yet hard-block
   editing — trips remain behind the passcode soft gate.
2. **Auth redirect URLs** — in the main project's Supabase Auth
   settings (Authentication → URL Configuration), add these to the
   redirect allowlist so Google OAuth (and email confirmation links)
   can return to this site. Leave the Site URL as the main site.
   - `https://youbetrippin.mimstudiospro.com/` (exact return target —
     the app sends `redirectTo`/`emailRedirectTo` as origin + `/`)
   - `https://youbetrippin.mimstudiospro.com/**` (wildcard cover)
   - `http://localhost:5173/**` (only for local `npm run dev` testing)

   Email/password sign-in needs no redirect entry. Sign-up behavior
   (email confirmation on/off) follows the main project's existing
   Auth settings. Forgot-password reset links return to the same
   root target above, so the allowlist entry covers them too.
   Sessions persist (`persistSession: true`, PKCE flow) and unlock
   the tab like the passcode does; the passcode path never depends
   on an account. On `*.mimstudiospro.com` the session is stored in
   the shared `Domain=.mimstudiospro.com` cookie (byte-identical
   `src/integrations/supabase/sharedCookieStorage.ts` +
   `previewAuthStorage.ts` from mimstudiospro.com/lang/terp; see
   mim-forge `references/sso-architecture.md`), so signing in on the
   main site carries over here and vice versa. Keep those two files
   identical across participating repos.

### AI suggestions Edge Function (optional, not wired to UI)

```bash
supabase functions deploy youbetrippin-ai-suggest   # main project
supabase secrets set OPENAI_API_KEY=sk-...          # owner's key
supabase secrets set OPENAI_MODEL=gpt-4o-mini       # optional
```

Without the secret the function returns 501; it requires a signed-in
account's access token either way.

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
