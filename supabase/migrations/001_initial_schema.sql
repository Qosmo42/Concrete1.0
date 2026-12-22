-- =============================================================================
-- TokenPilot (Meterline LLM Cost Optimizer) — Initial PostgreSQL Schema
-- Safe to run on Supabase PostgreSQL.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Public-safe cost optimization reports (NO PII stored in this table)
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null default 'LLM Cost Audit Report',
  workloads_json jsonb not null,
  results_json jsonb not null,
  total_current_monthly_usd numeric(12, 4) not null,
  total_optimized_monthly_usd numeric(12, 4) not null,
  total_meterline_monthly_usd numeric(12, 4) not null,
  monthly_savings_usd numeric(12, 4) not null,
  annual_savings_usd numeric(12, 4) not null,
  savings_percent numeric(6, 2) not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_slug on public.reports (slug);
create index if not exists idx_reports_created_at on public.reports (created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Lead captures & price-drop alert subscriptions (strictly private, PII)
-- -----------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.reports(id) on delete set null,
  email text not null,
  company_name text,
  role text,
  monthly_spend_band text,
  wants_meterline_call boolean not null default false,
  wants_price_alerts boolean not null default false,
  source_ip_hash text,
  created_at timestamptz not null default now()
);

create index if not exists idx_leads_email on public.leads (email);
create index if not exists idx_leads_created_at on public.leads (created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Daily LLM API spend tracking ($5.00/day UTC hard cap enforcement)
-- -----------------------------------------------------------------------------
create table if not exists public.llm_daily_spend (
  day_utc date primary key,
  spend_usd numeric(10, 6) not null default 0,
  request_count integer not null default 0,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- All writes & reads occur via Next.js server routes using service_role.
-- Anonymous/authenticated client keys have zero direct table access to leads
-- or spend counters. Public report lookup is explicitly sanitized in API/SSR.
-- -----------------------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.leads enable row level security;
alter table public.llm_daily_spend enable row level security;

-- Revoke public/anon access explicitly
revoke all on table public.reports from anon, authenticated;
revoke all on table public.leads from anon, authenticated;
revoke all on table public.llm_daily_spend from anon, authenticated;

