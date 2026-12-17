-- Station: access keys for assistants and scripts (server/connections.ts).  Idempotent; one transaction.  Run after 0001.
--
-- A key has no Supabase sign-in, so reading goes through two functions that take the key's hash and answer only for the
-- account it belongs to.  What they return is still encrypted.  Which sections a key may see is inside `sealed`, which
-- the database can't read, so the server applies that part.

begin;

create table if not exists public.connections (
  id           uuid primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  sealed       text not null check (char_length(sealed) <= 4000),
  can_write    boolean not null default false,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at   timestamptz
);
create index if not exists connections_user on public.connections (user_id);

-- People make, list and remove their own.  can_write and the hash can't be set or read back through these grants.
revoke all on table public.connections from public, anon, authenticated;
grant select (id, user_id, sealed, can_write, created_at, last_used_at, expires_at) on public.connections to authenticated;
grant insert (id, user_id, token_hash, sealed, expires_at) on public.connections to authenticated;
grant delete on public.connections to authenticated;
alter table public.connections enable row level security;
alter table public.connections force row level security;
drop policy if exists connections_own on public.connections;
create policy connections_own on public.connections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- At most 10 each.  The lock makes two requests at the same moment count one after the other.
create or replace function public.connections_limit()
returns trigger
language plpgsql volatile set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('connections ' || new.user_id, 0));
  if (select count(*) from public.connections c where c.user_id = new.user_id) >= 10 then
    raise sqlstate 'PT409' using message = 'too many connections';
  end if;
  return new;
end;
$$;
drop trigger if exists connections_limit on public.connections;
create trigger connections_limit before insert on public.connections
  for each row execute function public.connections_limit();

-- What a key opens.  Nothing for one that is unknown, turned off or expired.  Notes the last use once a minute.
create or replace function public.connection_open(hash text)
returns table (id uuid, user_id uuid, sealed text, wrapped text, key_version int)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.connections c set last_used_at = pg_catalog.now()
   where c.token_hash = hash and (c.expires_at is null or c.expires_at > pg_catalog.now())
     and (c.last_used_at is null or c.last_used_at < pg_catalog.now() - interval '1 minute');
  return query
    select c.id, c.user_id, c.sealed, k.wrapped, k.key_version
      from public.connections c join public.user_keys k on k.user_id = c.user_id
     where c.token_hash = hash and (c.expires_at is null or c.expires_at > pg_catalog.now());
end;
$$;

-- The same pages as records_page, for the account a key belongs to.
create or replace function public.connection_records(hash text, after_at timestamptz, after_id text)
returns table (id text, data text, synced_at timestamptz, more boolean)
language sql stable security definer set search_path = ''
as $$
  with who as (
    select c.user_id from public.connections c
     where c.token_hash = hash and (c.expires_at is null or c.expires_at > pg_catalog.now())
  ), near as (
    select r.id, r.synced_at, r.size
      from public.records r
     where r.user_id = (select w.user_id from who w) and (r.synced_at, r.id) > (after_at, after_id)
     order by r.synced_at, r.id
     limit 501
  ), summed as (
    select n.*, row_number() over w as nr, sum(n.size) over w - n.size as before, count(*) over () as total
      from near n window w as (order by n.synced_at, n.id)
  ), kept as (
    select s.*, count(*) over () as kept from summed s where s.nr <= 500 and s.before < 8000000
  )
  select k.id, r.data, r.synced_at, k.kept < k.total
    from kept k join public.records r on r.user_id = (select w.user_id from who w) and r.id = k.id
   order by r.synced_at, r.id;
$$;

revoke all on function public.connections_limit(), public.connection_open(text),
  public.connection_records(text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.connection_open(text), public.connection_records(text, timestamptz, text) to anon;

notify pgrst, 'reload schema';

commit;
