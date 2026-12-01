-- Todi M1: wellness check-ins and per-owner settings.

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  trigger text not null
    check (trigger in ('login', 'unlock', 'resume', 'interval', 'manual')),
  text text not null
    check (char_length(btrim(text)) between 1 and 20000 and char_length(text) <= 20000)
);

create index checkins_user_id_created_at_idx on public.checkins (user_id, created_at desc);

create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  checkin_interval_minutes integer not null default 180
    check (checkin_interval_minutes between 30 and 1440),
  updated_at timestamptz not null default now()
);

alter table public.checkins enable row level security;
alter table public.settings enable row level security;

revoke all on public.checkins from anon;
revoke all on public.settings from anon;
grant select, insert, update, delete on public.checkins to authenticated;
grant select, insert, update, delete on public.settings to authenticated;

create policy "checkins: owner select" on public.checkins
  for select to authenticated using (user_id = (select auth.uid()));
create policy "checkins: owner insert" on public.checkins
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "checkins: owner update" on public.checkins
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "checkins: owner delete" on public.checkins
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "settings: owner select" on public.settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "settings: owner insert" on public.settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "settings: owner update" on public.settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "settings: owner delete" on public.settings
  for delete to authenticated using (user_id = (select auth.uid()));
