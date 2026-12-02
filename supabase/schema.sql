-- ================= YouBeTrippin — schema =================
--
-- Run ONCE in the MAIN mimstudiospro project's SQL editor (Lovable Cloud:
-- Database > Manage > SQL editor). Do NOT run this on any other project.
-- Idempotent: safe to run again (CREATE IF NOT EXISTS,
-- DROP POLICY IF EXISTS, CREATE OR REPLACE, ON CONFLICT DO NOTHING).
--
-- What this does: creates public.youbetrippin_trips (the trips behind
-- youbetrippin.mimstudiospro.com — Hiram's trip-planning platform) and
-- public.youbetrippin_settings (key/value rows: the passcode hash and
-- the admins list). Trips are shared: everyone who signs in with the
-- passcode sees the same trips and can add or edit them.
--
-- The passcode gate is CLIENT-SIDE and this is the honest limit of
-- the design: the passcode itself is never stored anywhere — only its
-- SHA-256 hex hash (row `passcode_hash`) — but that hash IS readable
-- by anyone who can query the settings table, and a short or
-- guessable passcode can be brute-forced offline from it. RLS
-- therefore allows anon read/write on both tables: the gate keeps
-- casual visitors out; it is not real security, and the site says so.
-- Do NOT store anything sensitive in a trip.
--
-- What this seeds (the ONLY seeded rows):
--   * passcode_hash — the SHA-256 hash of the initial passcode Hiram
--     set. The plain passcode is NOT in this file.
--   * admins — ["Hiram"], the starting admins list. Admins can be
--     added or removed from the site's Admin area.
--   * Fortlandia — the April 22–26, 2027 Fort Wayne/Detroit trip,
--     transcribed VERBATIM from Hiram's plan. TBDs stay TBD; nothing
--     is invented. The JSON below is generated from src/lib/seed.ts
--     (scripts/seed-sql.mjs) so the SQL seed and the app can never
--     drift apart.
--
-- Prerequisites (must already exist in the main project — they do):
--   * auth.users (Supabase Auth). No user_roles / has_role use here:
--     sign-in is the shared passcode, not accounts.

-- 1. Tables ---------------------------------------------------------------
create table if not exists public.youbetrippin_trips (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  start_date date,
  end_date date,
  travelers text not null default '',
  status text not null default 'planning' check (status in ('planning', 'booked', 'done')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youbetrippin_trips_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint youbetrippin_trips_name check (char_length(btrim(name)) between 1 and 120),
  constraint youbetrippin_trips_dates check (start_date is null or end_date is null or end_date >= start_date)
);

create index if not exists youbetrippin_trips_start_idx on public.youbetrippin_trips (start_date, created_at);

create table if not exists public.youbetrippin_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  constraint youbetrippin_settings_key check (char_length(btrim(key)) between 1 and 120)
);

-- Keep updated_at honest on every edit.
create or replace function public.youbetrippin_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists youbetrippin_trips_updated_at on public.youbetrippin_trips;
create trigger youbetrippin_trips_updated_at
  before update on public.youbetrippin_trips
  for each row execute function public.youbetrippin_set_updated_at();

drop trigger if exists youbetrippin_settings_updated_at on public.youbetrippin_settings;
create trigger youbetrippin_settings_updated_at
  before update on public.youbetrippin_settings
  for each row execute function public.youbetrippin_set_updated_at();

-- 2. Row level security ----------------------------------------------------
-- The passcode gate is client-side (see the header): anon can read and
-- write both tables. Anyone with the passcode can use the site; anyone
-- without it is kept out by the UI only.
alter table public.youbetrippin_trips enable row level security;
alter table public.youbetrippin_settings enable row level security;

drop policy if exists "Anyone can read trips" on public.youbetrippin_trips;
create policy "Anyone can read trips" on public.youbetrippin_trips
  for select to anon, authenticated using (true);

drop policy if exists "Anyone can write trips" on public.youbetrippin_trips;
create policy "Anyone can write trips" on public.youbetrippin_trips
  for insert to anon, authenticated with check (true);

drop policy if exists "Anyone can update trips" on public.youbetrippin_trips;
create policy "Anyone can update trips" on public.youbetrippin_trips
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Anyone can delete trips" on public.youbetrippin_trips;
create policy "Anyone can delete trips" on public.youbetrippin_trips
  for delete to anon, authenticated using (true);

drop policy if exists "Anyone can read settings" on public.youbetrippin_settings;
create policy "Anyone can read settings" on public.youbetrippin_settings
  for select to anon, authenticated using (true);

drop policy if exists "Anyone can write settings" on public.youbetrippin_settings;
create policy "Anyone can write settings" on public.youbetrippin_settings
  for insert to anon, authenticated with check (true);

drop policy if exists "Anyone can update settings" on public.youbetrippin_settings;
create policy "Anyone can update settings" on public.youbetrippin_settings
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Anyone can delete settings" on public.youbetrippin_settings;
create policy "Anyone can delete settings" on public.youbetrippin_settings
  for delete to anon, authenticated using (true);

-- 3. Grants ---------------------------------------------------------------
grant select, insert, update, delete on public.youbetrippin_trips to anon, authenticated;
grant select, insert, update, delete on public.youbetrippin_settings to anon, authenticated;

-- 4. Seed ------------------------------------------------------------------
-- The initial passcode hash (SHA-256 hex). The plain passcode is NOT
-- in this file. The admin can change the passcode from the site's
-- Admin area; that writes a new hash here.
insert into public.youbetrippin_settings (key, value)
values ('passcode_hash', '5236f2dc48b099ef1b70ed63c79c3842bb13f63c445d35a052ff5b4c63560a66')
on conflict (key) do nothing;

-- The starting admins list. Admins can be added or removed from the
-- site's Admin area.
insert into public.youbetrippin_settings (key, value)
values ('admins', '["Hiram"]')
on conflict (key) do nothing;

-- Fortlandia — generated from src/lib/seed.ts (scripts/seed-sql.mjs).
insert into public.youbetrippin_trips (slug, name, start_date, end_date, travelers, status, details)
values ('fortlandia', 'Fortlandia', '2027-04-22', '2027-04-26', 'Brandon & Melissa O''Larey, Drew & Darcie Kora (Hiram hosting)', 'planning', '{"tagline":"Trip to Fort Wayne April 22–26, 2027 | Speaking assignments, seeing Drew''s hometown, and fulfilling Brandon''s long desire to see Detroit…","flights":["Thursday, April 22 • Delta EWR 8:15 PM → DTW 10:20 PM (nonstop, 2h 5m)","Monday, April 26 • Delta DTW 5:45 PM → EWR 7:29 PM (nonstop, 1h 44m)","Quoted fare: $307 per person, standard economy; $614 per couple, $1,228 for four if the same fare is available. Flights not booked. All times Eastern.","NOTE: I''ve been tracking prices to see if they drop, so far this is the best but Google claims that in January they may be a bit cheaper if still available"],"travelNotes":["Detroit to Fort Wayne: approximately 156–179 miles depending on route; about 3 hours driving. Allow 3½ hours with traffic and a stop. Rental car for four adults, luggage and meeting clothes; reserve a spacious sedan and confirm late-night collection."],"itinerary":[{"day":"Thursday, April 22","title":"The Great Escape","items":["3:45 PM (tentative) — Leave Bethel together. Allow roughly two hours or more for rush-hour travel to Newark; aim to reach economy parking by 5:45–6:00 PM. If release is later or traffic is heavy, adjust arrangements in advance.","6:15 PM — Shuttle to terminal, security and a quick airport dinner.","8:15 PM — Fly to Detroit.","10:20 PM — Land at DTW; take the rental-car shuttle. (Confirm the rental desk stays open after 11 PM and add flight details to reservation)","11:30 PM–midnight — Check into two rooms at a Detroit-area hotel. Airport/Dearborn is practical for a late arrival; downtown is an option if we prefer waking up in the city."]},{"day":"Friday, April 23","title":"A Little Detroit","items":["9:00 AM — Breakfast and proper coffee. Check out and load the car.","Anthology?","Madcap?","The Congregation?","10:00 AM — Detroit Institute of Arts, especially Diego Rivera''s Detroit Industry murals. An introduction to the city through art, architecture and its industrial history. Currently opens at 9 AM Fridays.","12:15 PM — Lunch in Midtown or Corktown.","Mudgie''s Delli?","1:30 PM — A short downtown architecture walk: the Guardian Building''s Art Deco lobby (subject to access), then a little time on the riverfront if weather permits. Alternatively, reserve a one-hour Motown Museum tour instead of the downtown walk. YOU KNOW I LOVE MOTOWN","4 PM — Leave Detroit for Fort Wayne. Coffee stop en route.","7:30 PM — Arrive in Fort Wayne, meet our hosts and settle in. Drew and Darcie stay with Drew''s parents; Brandon and Melissa stay in the sister''s home arranged by Hiram. Dinner with our hosts if convenient, otherwise keep it simple."]},{"day":"Saturday, April 24","title":"A Day with the Friends","items":["Morning — Breakfast with our respective hosts. Brandon gives the Bethel service talk at Hiram Morales'' congregation; Drew gives the Bethel service talk at his parents'' congregation. Times and meeting locations TBD.","Late morning — Join our respective congregations in the ministry.","Afternoon — Make ourselves available for hospitality, lunch and getting to know the brothers and sisters. Leave room for a little rest between activities.","Evening — No fixed plans. If the friends have something in mind, wonderful. Otherwise Drew can show us a little of his hometown, perhaps downtown Fort Wayne or a riverside walk, followed by dinner together. Prioritize time with the congregations over sightseeing."]},{"day":"Sunday, April 25","title":"Public Talks & Hospitality","items":["Morning / meeting time TBD — Brandon gives the public talk at Hiram''s hall; Drew gives the public talk at his parents'' hall. Confirm both meeting times and transport arrangements; one rental car may mean coordinating rides with hosts.","After the meetings — Keep the afternoon available for hospitality and conversation. Pack before the meetings if practical.","OPTIONS — One last night in Fort Wayne (if it''s ok to stay.) Drew/Hiram can show us a little of the town? OR Start Headed Back","5:30–6:00 PM (flexible) — Reunite, thank our hosts and drive toward Detroit. Adjust departure to respect hospitality arrangements and meeting schedules.","9:00–9:30 PM — Check into two rooms in Dearborn, near DTW, or Ann Arbor if we choose the Monday option there. No need for a late-night activity."]},{"day":"Monday, April 26","title":"One Last Morning","items":["OPTION A — Ann Arbor (my pick for a change of scenery)","9:00 AM — Breakfast and coffee, then wander Kerrytown and downtown. Browse a bookstore, stroll through Nickels Arcade and the University of Michigan campus. The university art museum is currently closed Mondays, so keep this a leisurely outdoor/shop-focused morning.","12:00 PM — Lunch together.","2:15 PM — Leave for DTW, allowing approximately 45–60 minutes including refueling and traffic buffer.","OPTION B — Detroit, unfinished business","9:00 AM — Coffee and breakfast in Corktown; visit Michigan Central''s exterior and public spaces if accessible, then explore the riverfront or downtown architecture we missed Friday.","12:00 PM — Lunch. (Detroit Pizza?)","2:00 PM — Depart downtown for DTW with time to refuel.","3:00–3:15 PM — Return rental car and take shuttle to terminal. Aim to be inside terminal by 3:45 PM (two hours before departure).","5:45 PM — Flight to Newark.","7:29 PM — Land, retrieve luggage and shuttle to economy parking.","8:30–9:00 PM — Drive back to Bethel.","10:00–11:00 PM — Estimated arrival at Bethel. Back to work Tuesday, April 27."]}],"accommodations":["Thursday, April 22 — Detroit area: two hotel rooms, late check-in.","Friday & Saturday, April 23–24 — Fort Wayne: Drew & Darcie with Drew''s parents; Brandon & Melissa hosted through Hiram (confirmed in his message; details TBD).","Sunday, April 25 — Detroit area or Ann Arbor: two hotel rooms."],"costs":[{"label":"Flights","value":"$1,228 total / $614 per couple"},{"label":"Hotel(s)","value":"TBD"},{"label":"Rental car (Thursday night–Monday afternoon)","value":"TBD"},{"label":"Fuel","value":"$55–85 total / $28–43 per couple"},{"label":"Newark parking","value":"$100–160 total / $50–80 per couple"}],"costNote":"Planning allowances only, not live hotel or car quotes. Assuming shared rental, parking and fuel, and each couple pays for its own hotel room.","thingsToConfirm":["Agree on flights and verify four seats at the quoted fare.","Request Friday and Monday off Bethel","Confirm Hiram''s and Drew''s parents'' congregation names, addresses, service talk times, public talk times and hospitality arrangements.","Coordinate transportation between the two halls and hosts.","Reserve rental car with late pickup, two hotel rooms for each Detroit-area night, and Newark long-term parking.","Decide on Detroit attractions and Monday''s destination; recheck April 2027 opening hours and reserve Motown if chosen."],"playlist":{"title":"Playlist — HI BRANDON!!!","note":"TBD — a collaborative road-trip playlist.","tracks":["Detroit, Lift Up Your Weary Head! (Sufjan Stevens)","The Tracks of My Tears (The Miracles)","Going to a Town (Rufus Wainwright)"]},"bonus":{"title":"BONUS — The Dickens of Detroit","intro":"Part of Detroit''s appeal for me is that I''ve spent years getting to know the city through the novels of my favorite author, Elmore Leonard. Time permitting, I''d love to visit a few of his old haunts and some of the real-life locations that found their way into his stories.","reading":["Driving Dutch Into His City Primeval — His longtime researcher Gregg Sutter revisits an actual 1980 excursion through Detroit with Leonard.","The Dickens of Detroit — A literary journey through Detroit accompanied by Leonard''s son and grandson.","Elmore Leonard, At Home in Detroit — A 2010 NPR interview and drive through his old haunts with the man himself."],"places":[{"name":"John K. King Used & Rare Books","note":"Leonard himself shopped here. A 1996 New Yorker profile even documents one of his visits. Housed in a former glove factory, the bookstore contains approximately a million books across four floors. Imagine finding a signed first edition of Swag in Detroit itself!!!"},{"name":"The Painted Lady Lounge — 2930 Jacob Street, Hamtramck · Friday from 4 PM","note":"Formerly Lili''s, this neighborhood bar features in the climax of Leonard''s 1981 novel Split Images. It''s still operating as an unpretentious neighborhood bar with an impressive bourbon selection."},{"name":"The former Detroit Police Headquarters — 1300 Beaubien Street, Detroit","note":"Perhaps the most significant location in Leonard''s development as a crime writer. He spent considerable time here researching homicide detectives. His experiences helped inspire City Primeval: High Noon in Detroit."},{"name":"Greenwood Cemetery","note":"Leonard''s final resting place in Birmingham, Michigan. He specifically requested to be buried here, not far from the house where he spent his later years writing. His gravestone bears the inscription “The Dickens of Detroit.”"},{"name":"University of Detroit Mercy — Elmore Leonard Collection","note":"Leonard graduated here in 1950, studying English and philosophy. His alma mater maintains a special collection dedicated to him at its McNichols Campus Library."}]},"places":[{"name":"Penny Drip","note":"one of the city''s coolest cafes / bars. amazing espresso martinis. Also a hipster barbershop."},{"name":"Spoke + Ivy","note":"Good food and cool vibe, speakeasy downstairs with rum-focused drinks."},{"name":"Antwerp Distillery","note":"Distillery owned by my friend Jeff Cook (the guy who got me into cycling). It''s a hike from Fort Wayne over the Ohio border, but would be cool to check out."},{"name":"Fancy & Staple","note":"Hip gift shop. Always find something in there"},{"name":"The Brass Rail","note":"Fort Wayne''s best dive bar. Tons of punk shows."},{"name":"Electric Works","note":"Old GE factory turned food market and event space. Very cool, though last time we there it was really sleepy… stuff closed up. Might not be worth the drop in."},{"name":"The Abstract","note":"Hip bougie bar."},{"name":"J K O''Donnell''s","note":"Irish Gastro pub. Still pretty great. Work popping in for a Snake Bite. This was one of the first places to open (c.2007) in downtown Fort Wayne to help bring it back."},{"name":"Dash-In","note":"Solid lunch option. Been around a long time. Tons of beers on tap."},{"name":"Dana''s","note":"New bar / restaurant might want to try. Not sure if it''s any good."},{"name":"Night Train","note":"Basement bar below dana''s. Never been, looks hopeful. https://www.nighttrainbar.com Would definitely like to try this."},{"name":"Conjure Coffee","note":"~ Cafe & Coffee Roastery Great cafe"},{"name":"Ophelia''s","note":"great brunch spot. Date night. Date brunch."},{"name":"Hop River Brewing Company","note":"Rad brewery"},{"name":"Draft Taproom & Coffee","note":"Every time I visit I don''t get to go here, but my sister loves it. Says it''s a great little place for coffee or beer."}],"notes":["Five days away. Two days off Bethel. Four friends."]}'::jsonb)
on conflict (slug) do nothing;
-- (end of seed)

-- Verification (run one at a time in the SQL editor):
-- select count(*) from public.youbetrippin_trips;        -- expect 1 (Fortlandia)
-- select slug, name, start_date, end_date, status from public.youbetrippin_trips; -- expect fortlandia / Fortlandia / 2027-04-22 / 2027-04-26 / planning
-- select key, left(value, 12) from public.youbetrippin_settings; -- expect passcode_hash + admins rows (hash truncated on purpose)
-- select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename like 'youbetrippin%'; -- expect 2 rows, rowsecurity true
-- select policyname from pg_policies where schemaname = 'public' and tablename = 'youbetrippin_trips'; -- expect: Anyone can read trips, Anyone can write trips, Anyone can update trips, Anyone can delete trips
-- select policyname from pg_policies where schemaname = 'public' and tablename = 'youbetrippin_settings'; -- expect the same four for settings
