-- Station: access keys that may also add and edit (server/edits.ts).  Idempotent; one transaction.  Run after 0002.

begin;

-- Set when a key is made and never changed afterwards: there is no update grant.
grant insert (can_write) on public.connections to authenticated;

-- Saves items for the account a key belongs to, all of them or none.  Only for a key that may write.  `was` is the edit
-- time of the version being replaced, or null for something new; if that has changed meanwhile, nothing is saved.
-- Nothing here deletes.
create or replace function public.connection_save(hash text, items jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  who uuid;
  item jsonb;
begin
  select c.user_id into who from public.connections c
   where c.token_hash = hash and c.can_write and (c.expires_at is null or c.expires_at > pg_catalog.now());
  if who is null then
    raise sqlstate 'PT403' using message = 'this key can only read';
  end if;
  if pg_catalog.jsonb_typeof(items) <> 'array' or pg_catalog.jsonb_array_length(items) > 60 then
    raise sqlstate 'PT400' using message = 'too many items';
  end if;
  for item in select i.value from pg_catalog.jsonb_array_elements(items) i order by i.value ->> 'id' loop
    if item ->> 'was' is null then
      insert into public.records (user_id, id, data, updated_at)
      values (who, item ->> 'id', item ->> 'data', (item ->> 'updated_at')::bigint)
      on conflict do nothing;
    else
      update public.records r set data = item ->> 'data', updated_at = (item ->> 'updated_at')::bigint
       where r.user_id = who and r.id = item ->> 'id' and r.updated_at = (item ->> 'was')::bigint;
    end if;
    if not found then
      raise sqlstate 'PT409' using message = 'changed meanwhile';
    end if;
  end loop;
end;
$$;
revoke all on function public.connection_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.connection_save(text, jsonb) to anon;

notify pgrst, 'reload schema';

commit;
