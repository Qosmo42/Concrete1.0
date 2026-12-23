-- Autopilot: database + storage setup.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run again.
-- The factory, publisher and analytics jobs use the secret (service role) key and bypass row-level security.
-- The control room logs in as the owner and can only read, approve, deny, retry and log earnings.

-- ---------- owner ----------
create table if not exists public.app_owner (email text primary key);

-- The first login user created becomes the owner automatically.
create or replace function public.claim_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.app_owner) then
    insert into public.app_owner(email) values (lower(new.email));
  end if;
  return new;
end $$;
drop trigger if exists claim_owner on auth.users;
create trigger claim_owner after insert on auth.users for each row execute function public.claim_owner();
insert into public.app_owner(email)
  select lower(email) from auth.users where not exists (select 1 from public.app_owner)
  order by created_at limit 1;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner where email = lower(auth.jwt() ->> 'email'))
$$;

-- ---------- posts ----------
do $$ begin
  create type public.post_status as enum ('pending','regenerating','approved','denied','posted','failed');
exception when duplicate_object then null; end $$;

create table if not exists public.posts (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  slot_date     date,                       -- the day this reel fills
  slot_index    smallint,                   -- 0, 1, 2 = first, second, third slot of that day
  topic         text,
  style         text,                       -- hook style, e.g. "Tool comparison"; analytics ranks these
  source_url    text,                       -- the news item or launch it came from
  hook          text,
  script        text,
  caption       text,
  hashtags      text,
  video_path    text,                       -- path inside the "reels" bucket
  duration_s    numeric(5,1),
  version       int not null default 1,     -- goes up each time "Another" remakes it
  status        public.post_status not null default 'pending',
  scheduled_at  timestamptz,
  deny_reason   text,
  ig_id text, tt_id text, yt_id text,       -- platform post ids
  ig_state text, tt_state text, yt_state text, -- posted | draft | private | failed, per platform
  error         text,
  retry_count   int not null default 0,
  posted_at     timestamptz,
  video_deleted_at timestamptz              -- publisher deletes the file after all platforms have it
);
create index if not exists posts_status_sched on public.posts (status, scheduled_at);
create index if not exists posts_slot on public.posts (slot_date, slot_index);

create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before update on public.posts for each row execute function public.touch();

-- ---------- stats, earnings, settings ----------
create table if not exists public.post_stats (
  post_id  bigint not null references public.posts(id) on delete cascade,
  platform text   not null check (platform in ('instagram','tiktok','youtube')),
  date     date   not null,
  views int default 0, likes int default 0, comments int default 0, shares int default 0, follows int default 0,
  primary key (post_id, platform, date)
);

create table if not exists public.earnings (
  id          bigint generated always as identity primary key,
  week_ending date not null,
  source      text not null,
  clicks      int  not null default 0,
  amount      numeric(10,2) not null default 0,
  entered_by  text not null default 'manual',  -- manual | api
  created_at  timestamptz not null default now()
);

create table if not exists public.settings (
  key   text primary key,
  value jsonb not null
);
insert into public.settings(key, value) values
  ('posting_times', '["09:00","12:30","19:00"]'),
  ('timezone',      '"America/New_York"'),
  ('daily_volume',  '3'),
  ('voice',         '"en-US-AndrewNeural"'),
  ('avoid_list',    '["Crypto trading bots","AI girlfriend apps"]'),
  ('affiliate_programs', '[]'),
  ('top_styles',    '[]')             -- written by the weekly self-tuning job
on conflict (key) do nothing;

-- ---------- row-level security ----------
alter table public.app_owner  enable row level security;
alter table public.posts      enable row level security;
alter table public.post_stats enable row level security;
alter table public.earnings   enable row level security;
alter table public.settings   enable row level security;

drop policy if exists owner_read on public.posts;
create policy owner_read on public.posts for select to authenticated using (public.is_owner());
drop policy if exists owner_decide on public.posts;
create policy owner_decide on public.posts for update to authenticated
  using (public.is_owner())
  with check (public.is_owner() and status in ('pending','regenerating','approved','denied'));
-- Table access. Newer Supabase projects grant nothing by default, so it is spelled out here;
-- the policies above then limit every row to the owner. Strangers (anon) get nothing.
revoke all on public.posts, public.post_stats, public.earnings, public.settings, public.app_owner from anon, authenticated;
grant usage on schema public to authenticated;
grant select on public.posts, public.post_stats, public.settings, public.app_owner to authenticated;
-- The owner may only change these post columns; everything else is written by the jobs.
grant update (status, deny_reason, scheduled_at, caption, hashtags, error) on public.posts to authenticated;
grant update (value) on public.settings to authenticated;
grant select, insert, update, delete on public.earnings to authenticated;
grant execute on function public.is_owner() to authenticated, anon;
-- The jobs use the secret key (service_role).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

drop policy if exists owner_read on public.post_stats;
create policy owner_read on public.post_stats for select to authenticated using (public.is_owner());

drop policy if exists owner_all on public.earnings;
create policy owner_all on public.earnings for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists owner_read on public.settings;
create policy owner_read on public.settings for select to authenticated using (public.is_owner());
drop policy if exists owner_write on public.settings;
create policy owner_write on public.settings for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists owner_self on public.app_owner;
create policy owner_self on public.app_owner for select to authenticated using (public.is_owner());

-- Live updates in the control room (a remade reel appears without refreshing).
do $$ begin
  alter publication supabase_realtime add table public.posts;
exception when duplicate_object then null; end $$;

-- ---------- storage ----------
-- Public bucket: Instagram fetches the video by URL. Only the jobs (secret key) can upload or delete.
-- 50 MB cap per file (the free-plan upload limit); the factory aims for about 10 MB per reel.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reels', 'reels', true, 52428800, array['video/mp4'])
on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = array['video/mp4'];
