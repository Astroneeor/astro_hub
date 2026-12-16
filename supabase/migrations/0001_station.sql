-- Station: tables, access rules and account functions.  Idempotent; one transaction.
-- Run as `postgres`, after GoTrue and Storage have started once (they create auth.users and storage.buckets).
--
-- The Station server calls PostgREST and Storage with each person's own token, so these rules decide who sees what
-- even if the server has a bug.  `anon` can only fetch a calendar link's locked file by its hash (calendar_feed).  Values arrive already encrypted (server/crypto.ts).

begin;

---------------------------------------------------------------------------------------
-- Tables
---------------------------------------------------------------------------------------

-- id is a keyed hash of the item's type and id; data is the encrypted item in base64.
-- updated_at is the app's edit time in milliseconds and decides which edit wins.
create table if not exists public.records (
  user_id    uuid not null references auth.users (id) on delete cascade,
  id         text not null check (char_length(id) between 1 and 64),
  data       text not null check (char_length(data) <= 6000000),
  size       int generated always as (char_length(data)) stored,
  updated_at bigint not null,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index if not exists records_sync on public.records (user_id, synced_at, id);

-- Each account's encryption key, locked by the server's master key.  Written once.
create table if not exists public.user_keys (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  wrapped     text not null check (char_length(wrapped) <= 500),
  key_version int not null,
  created_at  timestamptz not null default now()
);

-- The calendar link (server/calendar.ts): one per account, found by a hash of the link, locked with a key made from
-- the link, so neither the database nor its backups can read it without the link itself.
create table if not exists public.calendar_feeds (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  data       text not null check (char_length(data) <= 4000000),
  updated_at timestamptz not null default now()
);

---------------------------------------------------------------------------------------
-- Privileges and row level security.  Supabase grants everything on new objects by default, so revoke first.
---------------------------------------------------------------------------------------

revoke all on table public.records, public.user_keys from public, anon, authenticated;
grant select, insert, update on public.records to authenticated;
grant select, insert on public.user_keys to authenticated;
revoke all on table public.calendar_feeds from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_feeds to authenticated;
alter table public.calendar_feeds enable row level security;
alter table public.calendar_feeds force row level security;
drop policy if exists calendar_feeds_own on public.calendar_feeds;
create policy calendar_feeds_own on public.calendar_feeds for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.records   enable row level security;
alter table public.user_keys enable row level security;
alter table public.records   force row level security;
alter table public.user_keys force row level security;

drop policy if exists records_own on public.records;
create policy records_own on public.records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists user_keys_read on public.user_keys;
create policy user_keys_read on public.user_keys for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists user_keys_add on public.user_keys;
create policy user_keys_add on public.user_keys for insert to authenticated with check (user_id = (select auth.uid()));

-- Newest edit wins: an update carrying an older edit is dropped without an error, and the sender then downloads the
-- newer one.  The sync time is always the server's.
create or replace function public.records_stamp()
returns trigger
language plpgsql volatile set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

-- One page of changes after a position, oldest first: at most 500 rows and about 8 MB, but always at least one row, so
-- a run of photos can't build a giant answer.  Runs as the caller, so the policy above applies.
create or replace function public.records_page(after_at timestamptz, after_id text)
returns table (id text, data text, synced_at timestamptz, more boolean)
language sql stable security invoker set search_path = ''
as $$
  with near as (
    select r.id, r.synced_at, r.size
      from public.records r
     where r.user_id = (select auth.uid()) and (r.synced_at, r.id) > (after_at, after_id)
     order by r.synced_at, r.id
     limit 501
  ), summed as (
    select n.*, row_number() over w as nr, sum(n.size) over w - n.size as before, count(*) over () as total
      from near n window w as (order by n.synced_at, n.id)
  ), kept as (
    select s.*, count(*) over () as kept from summed s where s.nr <= 500 and s.before < 8000000
  )
  select k.id, r.data, r.synced_at, k.kept < k.total
    from kept k join public.records r on r.user_id = (select auth.uid()) and r.id = k.id
   order by r.synced_at, r.id;
$$;

---------------------------------------------------------------------------------------
-- Files: one private bucket, one folder per account.  25 MB plus the encryption overhead.
---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', false, 26214400 + 1024)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists station_files_own on storage.objects;
create policy station_files_own on storage.objects for all to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.file_bytes()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
    from storage.objects o
   where o.bucket_id = 'files' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;

---------------------------------------------------------------------------------------
-- Accounts
---------------------------------------------------------------------------------------

-- What a calendar app gets for a link.  Knowing the hash isn't enough: the file opens only with the link.
create or replace function public.calendar_feed(hash text)
returns text
language sql stable security definer set search_path = ''
as $$ select f.data from public.calendar_feeds f where f.token_hash = hash $$;

-- Deletes only the caller; records and key go with them.  The server removes their files first.
create or replace function public.delete_account()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from auth.users u where u.id = auth.uid();
end;
$$;

-- GoTrue asks this before creating any account (email or Google).  To change the limit, edit the number and re-run.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when (select count(*) from auth.users) >= 50
    then jsonb_build_object('error', jsonb_build_object('http_code', 403,
           'message', 'Station is full right now. New accounts are paused.'))
    else '{}'::jsonb end;
$$;

-- Sign-ups that never typed their code would otherwise hold a place forever.
create or replace function public.purge_unconfirmed()
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from auth.users u
   where u.email_confirmed_at is null and u.created_at < pg_catalog.now() - interval '7 days';
$$;

-- GoTrue keeps the password of whoever registered an address first, even if someone else later proves they own it.
-- So confirming an address drops any password set before, and the app then saves the one its person typed.
-- An empty value matches no login.  (Same approach as HABIT//GAME.)
create or replace function public.auth_drop_unproven_password()
returns trigger
language plpgsql volatile set search_path = ''
as $$
begin
  new.encrypted_password := '';
  return new;
end;
$$;
drop trigger if exists station_unproven_password on auth.users;
create trigger station_unproven_password before update on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.auth_drop_unproven_password();

-- Google hands over a name, a photo and more.  Station asks for a name itself and keeps it encrypted, so only what
-- sign-in needs stays here.
create or replace function public.auth_drop_profile()
returns trigger
language plpgsql volatile set search_path = ''
as $$
declare
  kept constant text[] := array['sub', 'iss', 'provider_id', 'email', 'email_verified', 'phone_verified'];
begin
  if tg_table_name = 'users' then
    new.raw_user_meta_data := (select coalesce(pg_catalog.jsonb_object_agg(key, value), '{}')
      from pg_catalog.jsonb_each(coalesce(new.raw_user_meta_data, '{}')) where key = any (kept));
  else
    new.identity_data := (select coalesce(pg_catalog.jsonb_object_agg(key, value), '{}')
      from pg_catalog.jsonb_each(coalesce(new.identity_data, '{}')) where key = any (kept));
  end if;
  return new;
end;
$$;
drop trigger if exists station_drop_profile on auth.users;
create trigger station_drop_profile before insert or update of raw_user_meta_data on auth.users
  for each row execute function public.auth_drop_profile();
drop trigger if exists station_drop_profile on auth.identities;
create trigger station_drop_profile before insert or update of identity_data on auth.identities
  for each row execute function public.auth_drop_profile();

revoke all on function public.auth_drop_profile() from public, anon, authenticated;
revoke all on function public.records_stamp(), public.records_page(timestamptz, text), public.file_bytes(), public.delete_account(),
  public.hook_before_user_created(jsonb), public.purge_unconfirmed(), public.auth_drop_unproven_password()
  from public, anon, authenticated;
grant execute on function public.records_page(timestamptz, text), public.file_bytes(), public.delete_account()
  to authenticated;
revoke all on function public.calendar_feed(text) from public, anon, authenticated;
grant usage on schema public to anon;
grant execute on function public.calendar_feed(text) to anon;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

create extension if not exists pg_cron;
select cron.schedule('station-purge', '17 4 * * *', 'select public.purge_unconfirmed()');

notify pgrst, 'reload schema';

commit;
