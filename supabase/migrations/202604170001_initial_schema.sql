-- ============================================================================
-- 港力 HKBarbell — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- ============================================================================
-- Run this migration in Supabase SQL Editor or via `supabase db push`.
-- Covers:
--   1. Member Profiles & Roles (member / gym_owner / admin)
--   2. Custom Exercises (Main / Accessory + SBD Link)
--   3. Daily Workout Sets (Calendar Log + e1RM + Gear)
--   4. Hong Kong Gyms Directory + Owner Verification Workflow
--   5. Gym Powerlifting-Friendly Ratings (1-5 stars) & Favorites
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Profiles (extends Supabase auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'member' check (role in ('member', 'gym_owner', 'admin')),
  preferred_unit text not null default 'kg' check (preferred_unit in ('kg', 'lb')),
  preferred_locale text not null default 'zh-HK' check (preferred_locale in ('zh-HK', 'en')),
  weight_class text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper function to check admin role without triggering recursive RLS
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Automatically create profile on new Supabase Auth user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles RLS
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own_safe" on public.profiles;
create policy "profiles_update_own_safe"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select role from public.profiles where id = auth.uid())
  );

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update"
  on public.profiles for update
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. Custom Exercises (Main / Accessory + SBD Link)
-- ----------------------------------------------------------------------------
create table if not exists public.custom_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name_zh text not null,
  name_en text not null,
  category text not null default 'accessory' check (category in ('main', 'accessory')),
  sbd_link text not null default 'none' check (sbd_link in ('squat', 'bench', 'deadlift', 'none')),
  created_at timestamptz not null default now()
);

create index if not exists idx_custom_exercises_user on public.custom_exercises(user_id);
alter table public.custom_exercises enable row level security;

drop policy if exists "custom_exercises_owner_all" on public.custom_exercises;
create policy "custom_exercises_owner_all"
  on public.custom_exercises for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Workout Sets (Daily Calendar Log)
-- ----------------------------------------------------------------------------
create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_date date not null,
  exercise_id text not null,
  exercise_name text not null,
  lift_group text not null default 'accessory' check (lift_group in ('squat', 'bench', 'deadlift', 'accessory')),
  category text not null default 'main' check (category in ('main', 'accessory')),
  is_warmup boolean not null default false,
  weight_kg numeric(6,2) not null check (weight_kg >= 0),
  reps int not null check (reps > 0),
  rpe numeric(3,1) check (rpe is null or (rpe >= 5.0 and rpe <= 10.0)),
  gear text[] not null default '{}',
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_sets_user_date on public.workout_sets(user_id, workout_date desc);
alter table public.workout_sets enable row level security;

drop policy if exists "workout_sets_owner_all" on public.workout_sets;
create policy "workout_sets_owner_all"
  on public.workout_sets for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 4. Hong Kong Gyms Directory & Owner Verification Queue
-- ----------------------------------------------------------------------------
create table if not exists public.gyms (
  id text primary key,
  chain text not null default 'independent'
    check (chain in ('247', 'anytime', 'efx24', 'go24', 'pure', 'independent')),
  name_zh text not null,
  name_en text not null,
  region text not null check (region in ('hk-island', 'kowloon', 'new-territories', 'islands')),
  district text not null default '',
  mtr_zh text not null default '',
  mtr_en text not null default '',
  address text default '',
  drop_in_hkd int not null default 0 check (drop_in_hkd >= 0),
  monthly_hkd int not null default 0 check (monthly_hkd >= 0),
  chalk_ok boolean not null default false,
  combo_rack boolean not null default false,
  calibrated_plates boolean not null default false,
  open_24h boolean not null default false,
  tags text[] not null default '{}',
  note_zh text default '',
  note_en text default '',
  -- Verification workflow
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  verified boolean not null default false,
  submitted_by uuid references auth.users(id) on delete set null,
  owner_proof text default '',
  admin_review_note text default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gyms_status on public.gyms(status);
create index if not exists idx_gyms_chain_region on public.gyms(chain, region);
alter table public.gyms enable row level security;

-- Public can read approved gyms; submitters can read their own pending/rejected gyms; admins read all
drop policy if exists "gyms_select_public_or_owner_or_admin" on public.gyms;
create policy "gyms_select_public_or_owner_or_admin"
  on public.gyms for select
  using (
    status = 'approved'
    or submitted_by = auth.uid()
    or public.is_admin()
  );

-- Authenticated members can submit new gyms (forced to status = 'pending', verified = false)
drop policy if exists "gyms_insert_member_pending" on public.gyms;
create policy "gyms_insert_member_pending"
  on public.gyms for insert
  with check (
    auth.uid() is not null
    and submitted_by = auth.uid()
    and status = 'pending'
    and verified = false
  );

-- Only admins can approve, reject, verify, edit or delete gyms
drop policy if exists "gyms_admin_update" on public.gyms;
create policy "gyms_admin_update"
  on public.gyms for update
  using (public.is_admin());

drop policy if exists "gyms_admin_delete" on public.gyms;
create policy "gyms_admin_delete"
  on public.gyms for delete
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. Gym Ratings (Powerlifting-Friendly 1-5 Stars) & User Favorites
-- ----------------------------------------------------------------------------
create table if not exists public.gym_ratings (
  gym_id text not null references public.gyms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text default '',
  updated_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);

alter table public.gym_ratings enable row level security;

drop policy if exists "gym_ratings_public_read" on public.gym_ratings;
create policy "gym_ratings_public_read"
  on public.gym_ratings for select
  using (true);

drop policy if exists "gym_ratings_member_upsert" on public.gym_ratings;
create policy "gym_ratings_member_upsert"
  on public.gym_ratings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace view public.gym_rating_summary as
select
  gym_id,
  round(avg(stars)::numeric, 2) as avg_rating,
  count(*)::int as rating_count
from public.gym_ratings
group by gym_id;

create table if not exists public.gym_favorites (
  gym_id text not null references public.gyms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);

alter table public.gym_favorites enable row level security;

drop policy if exists "gym_favorites_owner_all" on public.gym_favorites;
create policy "gym_favorites_owner_all"
  on public.gym_favorites for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- Helper: Promote a user to Admin (run manually in Supabase SQL Editor)
-- ============================================================================
-- update public.profiles set role = 'admin' where email = 'your-admin@example.com';
