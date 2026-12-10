-- ============ YouBeTrippin — trip members & roles ============
--
-- Run ONCE in the MAIN mimstudiospro project's SQL editor
-- (freqksgnswajwhfbubec), AFTER supabase/schema.sql. Idempotent:
-- safe to run again.
--
-- What this adds: public.youbetrippin_trip_members — per-trip roles
-- (owner / editor / viewer) for OPTIONAL real accounts
-- (email/password + Google on the main project). The shared passcode
-- keeps working exactly as before; this table only records who is
-- who on a trip. It does NOT change RLS on youbetrippin_trips, so
-- nobody with the passcode is locked out, and a "viewer" role is
-- advisory until a later, deliberate lockdown.
--
-- Invite flow: an owner inserts a row with the invitee's email and
-- user_id NULL (pending). When that person signs in, the app calls
-- youbetrippin_claim_memberships(), which links pending rows for
-- their email to their auth user. Bootstrap: for a trip with NO
-- member rows at all (e.g. Fortlandia), a signed-in user may call
-- youbetrippin_claim_trip_ownership(slug) to become its first owner;
-- it refuses once any member exists.
--
-- RLS: authenticated only (no anon). Members read their own rows; a
-- trip's owner reads and manages all rows for that trip; a member
-- may delete their own row (leave). The last owner of a trip cannot
-- be removed or demoted (trigger). Helper functions are
-- SECURITY DEFINER so policies never recurse into this table's RLS.

-- 1. Table -----------------------------------------------------------------
create table if not exists public.youbetrippin_trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_slug text not null
    references public.youbetrippin_trips (slug) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'viewer'
    check (role in ('owner', 'editor', 'viewer')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youbetrippin_trip_members_email_lower
    check (email = lower(btrim(email)) and position('@' in email) > 1)
);

-- One row per (trip, email) — covers pending invites and claimed rows.
create unique index if not exists youbetrippin_trip_members_trip_email_idx
  on public.youbetrippin_trip_members (trip_slug, email);
-- One claimed row per (trip, user); pending rows (user_id null) exempt.
create unique index if not exists youbetrippin_trip_members_trip_user_idx
  on public.youbetrippin_trip_members (trip_slug, user_id)
  where user_id is not null;
create index if not exists youbetrippin_trip_members_user_idx
  on public.youbetrippin_trip_members (user_id);

create or replace function public.youbetrippin_members_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  new.email = lower(btrim(new.email));
  return new;
end;
$$;

drop trigger if exists youbetrippin_trip_members_updated_at
  on public.youbetrippin_trip_members;
create trigger youbetrippin_trip_members_updated_at
  before update on public.youbetrippin_trip_members
  for each row execute function public.youbetrippin_members_set_updated_at();

-- 2. Helpers (security definer: bypass RLS, so policies don't recurse) -----
create or replace function public.youbetrippin_trip_role(p_trip_slug text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.youbetrippin_trip_members m
  where m.trip_slug = p_trip_slug
    and m.user_id = (select auth.uid())
  limit 1;
$$;

create or replace function public.youbetrippin_is_trip_owner(p_trip_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.youbetrippin_trip_role(p_trip_slug) = 'owner', false);
$$;

revoke all on function public.youbetrippin_trip_role(text) from public, anon;
revoke all on function public.youbetrippin_is_trip_owner(text) from public, anon;
grant execute on function public.youbetrippin_trip_role(text) to authenticated;
grant execute on function public.youbetrippin_is_trip_owner(text) to authenticated;

-- 3. Claim RPCs --------------------------------------------------------------
-- Link pending invites (user_id null) for my account email to me.
create or replace function public.youbetrippin_claim_memberships()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_count integer;
begin
  if v_uid is null then
    return 0;
  end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_uid;
  if v_email is null or v_email = '' then
    return 0;
  end if;
  update public.youbetrippin_trip_members m
     set user_id = v_uid
   where m.user_id is null
     and m.email = v_email
     and not exists (
       select 1 from public.youbetrippin_trip_members claimed
       where claimed.trip_slug = m.trip_slug
         and claimed.user_id = v_uid
     );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Bootstrap: become owner of a trip that has no members at all yet.
create or replace function public.youbetrippin_claim_trip_ownership(p_trip_slug text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
begin
  if v_uid is null then
    return false;
  end if;
  -- Serialize bootstraps for this trip so two first-claims can't both win.
  perform pg_advisory_xact_lock(hashtext('youbetrippin-members:' || p_trip_slug));
  if not exists (select 1 from public.youbetrippin_trips t where t.slug = p_trip_slug) then
    return false;
  end if;
  if exists (
    select 1 from public.youbetrippin_trip_members m where m.trip_slug = p_trip_slug
  ) then
    return false;
  end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_uid;
  if v_email is null or v_email = '' then
    return false;
  end if;
  insert into public.youbetrippin_trip_members (trip_slug, user_id, email, role)
  values (p_trip_slug, v_uid, v_email, 'owner');
  return true;
end;
$$;

revoke all on function public.youbetrippin_claim_memberships() from public, anon;
revoke all on function public.youbetrippin_claim_trip_ownership(text) from public, anon;
grant execute on function public.youbetrippin_claim_memberships() to authenticated;
grant execute on function public.youbetrippin_claim_trip_ownership(text) to authenticated;

-- 4. Protect the last owner --------------------------------------------------
create or replace function public.youbetrippin_protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (
       select 1 from public.youbetrippin_trip_members m
       where m.trip_slug = old.trip_slug
         and m.role = 'owner'
         and m.id <> old.id
     ) then
    raise exception 'A trip must keep at least one owner.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists youbetrippin_trip_members_last_owner
  on public.youbetrippin_trip_members;
create trigger youbetrippin_trip_members_last_owner
  before update of role or delete on public.youbetrippin_trip_members
  for each row execute function public.youbetrippin_protect_last_owner();

-- 5. Row level security --------------------------------------------------------
alter table public.youbetrippin_trip_members enable row level security;

drop policy if exists "Members read own rows, owners read trip rows"
  on public.youbetrippin_trip_members;
create policy "Members read own rows, owners read trip rows"
  on public.youbetrippin_trip_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.youbetrippin_is_trip_owner(trip_slug)
  );

drop policy if exists "Owners invite members"
  on public.youbetrippin_trip_members;
create policy "Owners invite members"
  on public.youbetrippin_trip_members
  for insert to authenticated
  with check (
    public.youbetrippin_is_trip_owner(trip_slug)
    and user_id is null
    and (invited_by is null or invited_by = (select auth.uid()))
  );

drop policy if exists "Owners update members"
  on public.youbetrippin_trip_members;
create policy "Owners update members"
  on public.youbetrippin_trip_members
  for update to authenticated
  using (public.youbetrippin_is_trip_owner(trip_slug))
  with check (public.youbetrippin_is_trip_owner(trip_slug));

drop policy if exists "Owners remove members, members may leave"
  on public.youbetrippin_trip_members;
create policy "Owners remove members, members may leave"
  on public.youbetrippin_trip_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or public.youbetrippin_is_trip_owner(trip_slug)
  );

-- 6. Grants (authenticated only; anon gets nothing) ----------------------------
revoke all on public.youbetrippin_trip_members from anon;
revoke insert, update on public.youbetrippin_trip_members from authenticated;
grant select, delete on public.youbetrippin_trip_members to authenticated;
grant insert (trip_slug, user_id, email, role, invited_by)
  on public.youbetrippin_trip_members to authenticated;
-- Owners may change only the role; user_id/email change solely via
-- the claim RPCs (security definer), never by direct update.
grant update (role) on public.youbetrippin_trip_members to authenticated;

-- Verification (run one at a time in the SQL editor):
-- select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename = 'youbetrippin_trip_members'; -- rowsecurity true
-- select policyname from pg_policies where schemaname = 'public' and tablename = 'youbetrippin_trip_members'; -- expect the four policies above
-- select count(*) from public.youbetrippin_trip_members; -- expect 0 until the first owner claims a trip in the app
