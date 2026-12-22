-- The shared database for team mode. Paste all of this into the Supabase SQL editor and run it once.
--
-- To let someone in:
--   1. Authentication > Users > Add user. Give them an email and a first password.
--   2. Run: insert into private.members select id from auth.users where email = 'sam@example.com';
-- To shut someone out: delete that user. Nobody else can read or change anything, even with an account.
-- Also turn off "Allow new users to sign up" under Authentication, because staff never need it.

-- The "private" schema can't be reached from the internet.
create schema private;
grant usage on schema private to authenticated;

create table private.members (user_id uuid primary key references auth.users (id) on delete cascade);
-- A second lock. With no rule that allows anything, only an admin can read or change this list.
alter table private.members enable row level security;

create function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.members m where m.user_id = (select auth.uid())) $$;
revoke execute on function private.is_member() from public;
grant execute on function private.is_member() to authenticated;

-- Quotes, past jobs and settings. The app checks the shape of "data" every time it reads it.
create table public.records (
  kind text not null check (kind in ('quote', 'past job', 'settings')),
  id text not null,
  data jsonb, -- Null once deleted, so every other computer learns that it is gone.
  version integer not null default 1,
  changed_at timestamptz not null default now(),
  changed_by text,
  primary key (kind, id)
);
create index records_changed_at on public.records (changed_at);

-- Row-level security: the database itself checks every single row, so a bug in the app can't leak anything.
alter table public.records enable row level security;
revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;
create policy "Members can read" on public.records for select to authenticated using ((select private.is_member()));
create policy "Members can add" on public.records for insert to authenticated with check ((select private.is_member()));
create policy "Members can change" on public.records for update to authenticated using ((select private.is_member())) with check ((select private.is_member()));

-- The database writes down who changed what and when. The app can't fake it.
create function private.stamp() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.version := case tg_op when 'INSERT' then 1 else old.version + 1 end;
  new.changed_at := clock_timestamp();
  new.changed_by := auth.jwt() ->> 'email';
  return new;
end $$;
create trigger stamp before insert or update on public.records for each row execute function private.stamp();

create function public.is_member() returns boolean
language sql stable set search_path = ''
as $$ select private.is_member() $$;

-- Everything, or only what changed since the last look.
create function public.load_records(since timestamptz default null) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if not private.is_member() then
    raise exception using errcode = '42501', message = 'not a member';
  end if;
  return jsonb_build_object(
    'now', clock_timestamp(),
    'records', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'id', r.id, 'data', r.data, 'version', r.version)), '[]'::jsonb)
      from public.records r
      -- Ten seconds of overlap, because a save that started earlier can finish later.
      where case when since is null then r.data is not null else r.changed_at > since - interval '10 seconds' end
    )
  );
end $$;

-- Saves every change or none of them. Version 0 means new. Refuses when someone else changed the same record first.
create function public.save_records(changes jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  change record;
begin
  if not private.is_member() then
    raise exception using errcode = '42501', message = 'not a member';
  end if;
  for change in select * from jsonb_to_recordset(changes) as c (kind text, id text, data jsonb, version integer) loop
    if change.version = 0 then
      insert into public.records (kind, id, data) values (change.kind, change.id, change.data) on conflict do nothing;
    else
      update public.records r set data = change.data where r.kind = change.kind and r.id = change.id and r.version = change.version;
    end if;
    if not found then
      -- PT409 makes the web address answer "409 Conflict".
      raise exception using errcode = 'PT409', message = 'changed by someone else';
    end if;
  end loop;
end $$;

revoke execute on function public.is_member(), public.load_records(timestamptz), public.save_records(jsonb) from public, anon;
grant execute on function public.is_member(), public.load_records(timestamptz), public.save_records(jsonb) to authenticated;
