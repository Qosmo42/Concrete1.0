-- ============================================================================
-- 港力 HKBarbell — Migration #2: Hong Kong Gyms Core Upgrade
-- Safe & backward-compatible (preserves all existing data)
-- Run in Supabase SQL Editor after 202604170001_initial_schema.sql
-- ============================================================================

-- 1. Allow 'snap' chain in public.gyms and add verified owner contact & claim fields
alter table public.gyms drop constraint if exists gyms_chain_check;
alter table public.gyms
  add constraint gyms_chain_check
  check (chain in ('247', 'anytime', 'efx24', 'snap', 'go24', 'pure', 'independent'));

alter table public.gyms
  add column if not exists whatsapp_contact text default '',
  add column if not exists ig_handle text default '',
  add column if not exists opening_hours text default '',
  add column if not exists claim_target_id text references public.gyms(id) on delete set null;

-- 2. Extend public.gym_ratings with 3 subjective powerlifting sub-scores & display name
alter table public.gym_ratings
  add column if not exists rack_score int check (rack_score is null or (rack_score between 1 and 5)),
  add column if not exists queue_score int check (queue_score is null or (queue_score between 1 and 5)),
  add column if not exists vibe_score int check (vibe_score is null or (vibe_score between 1 and 5)),
  add column if not exists reviewer_name text default '';

-- 3. Upgrade gym_rating_summary view to aggregate overall + 3 sub-scores
drop view if exists public.gym_rating_summary;
create view public.gym_rating_summary as
select
  gym_id,
  round(avg(stars)::numeric, 2) as avg_rating,
  count(*)::int as rating_count,
  round(avg(rack_score)::numeric, 2) as avg_rack,
  round(avg(queue_score)::numeric, 2) as avg_queue,
  round(avg(vibe_score)::numeric, 2) as avg_vibe
from public.gym_ratings
group by gym_id;

grant select on public.gym_rating_summary to anon, authenticated;
