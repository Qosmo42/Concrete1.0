-- ============================================================================
-- LifeOS Supabase Database Schema + Row Level Security (RLS)
-- Paste and run this entire script in your Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- Auto-update updated_at timestamp on row updates
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User Profiles & Settings (1 row per authenticated user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  email text not null default '',
  phone text not null default '',
  role text not null default '',
  bio text not null default '',
  avatar_url text not null default '',
  location text not null default '',
  user_code text not null default '',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Calendar Events
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  date text not null,
  day_label text not null default '',
  day_num integer not null default 1,
  start_time text not null,
  end_time text not null,
  duration_label text not null default '1h',
  category text not null default 'Personal',
  location text not null default '',
  description text not null default '',
  reminder text not null default '10 minutes before',
  recurrence text not null default 'Does not repeat',
  has_conflict boolean not null default false,
  attendees_count integer not null default 1,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Tasks (with subtasks & comments)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  description text not null default '',
  category text not null default 'Personal',
  priority text not null default 'Medium',
  status text not null default 'To do',
  project text not null default '',
  due_label text not null default '',
  due_date_time text not null default '',
  estimated_duration text not null default '30m',
  scheduled_block text,
  subtasks jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  is_today_priority boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Projects (with nested task checklist)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  description text not null default '',
  category text not null default 'Professional',
  status text not null default 'Active',
  deadline text not null,
  total_tasks integer not null default 0,
  completed_tasks integer not null default 0,
  resource_name text not null default '',
  tasks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Financial Transactions
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  subtitle text not null default '',
  category text not null,
  account text not null,
  date text not null,
  time text not null default '',
  type text not null,
  amount numeric not null default 0,
  payment_method text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Category Budgets
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  subtitle text not null default '',
  icon text not null default 'payments',
  spent numeric not null default 0,
  limit_amount numeric not null default 0,
  alert_threshold integer not null default 80,
  tone text not null default 'primary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Financial Accounts
create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  type text not null,
  identifier text not null default '',
  balance numeric not null default 0,
  limit_amount numeric,
  currency text not null default 'INR',
  last_activity text not null default 'Just now',
  icon text not null default 'account_balance',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Habits
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  category text not null default 'Personal',
  frequency text not null default 'Daily',
  target_label text not null default '15 mins',
  streak_days integer not null default 0,
  completed_today boolean not null default false,
  recent_dots jsonb not null default '[false, false, false]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Goals (with milestones)
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  description text not null default '',
  category text not null default 'Personal',
  due_date text not null,
  accent text not null default 'primary',
  milestones jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Workspace Suggestions
create table if not exists public.workspace_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  module_tag text not null,
  title text not null,
  description text not null default '',
  source_data text not null default '',
  expected_benefit text not null default '',
  impact_badge text not null default '',
  time_ago text not null default 'Just now',
  accent text not null default 'primary',
  icon text not null default 'lightbulb',
  action_type text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category text not null,
  title text not null,
  description text not null default '',
  time_ago text not null default 'Just now',
  unread boolean not null default true,
  link_label text not null default 'Open',
  target_route text not null default 'overview',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  timestamp_label text not null default 'Just now',
  action text not null,
  module text not null,
  outcome text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for user_id queries
create index if not exists idx_calendar_events_user on public.calendar_events(user_id);
create index if not exists idx_tasks_user on public.tasks(user_id);
create index if not exists idx_projects_user on public.projects(user_id);
create index if not exists idx_transactions_user on public.transactions(user_id);
create index if not exists idx_budgets_user on public.budgets(user_id);
create index if not exists idx_financial_accounts_user on public.financial_accounts(user_id);
create index if not exists idx_habits_user on public.habits(user_id);
create index if not exists idx_goals_user on public.goals(user_id);
create index if not exists idx_workspace_suggestions_user on public.workspace_suggestions(user_id);
create index if not exists idx_notifications_user on public.notifications(user_id);
create index if not exists idx_audit_logs_user on public.audit_logs(user_id);

-- updated_at triggers
drop trigger if exists set_updated_at_profiles on public.profiles;
create trigger set_updated_at_profiles before update on public.profiles for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_calendar_events on public.calendar_events;
create trigger set_updated_at_calendar_events before update on public.calendar_events for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_tasks on public.tasks;
create trigger set_updated_at_tasks before update on public.tasks for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_projects on public.projects;
create trigger set_updated_at_projects before update on public.projects for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_transactions on public.transactions;
create trigger set_updated_at_transactions before update on public.transactions for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_budgets on public.budgets;
create trigger set_updated_at_budgets before update on public.budgets for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_financial_accounts on public.financial_accounts;
create trigger set_updated_at_financial_accounts before update on public.financial_accounts for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_habits on public.habits;
create trigger set_updated_at_habits before update on public.habits for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_goals on public.goals;
create trigger set_updated_at_goals before update on public.goals for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_workspace_suggestions on public.workspace_suggestions;
create trigger set_updated_at_workspace_suggestions before update on public.workspace_suggestions for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_notifications on public.notifications;
create trigger set_updated_at_notifications before update on public.notifications for each row execute function public.handle_updated_at();

drop trigger if exists set_updated_at_audit_logs on public.audit_logs;
create trigger set_updated_at_audit_logs before update on public.audit_logs for each row execute function public.handle_updated_at();

-- ============================================================================
-- Table & Schema Permissions for Authenticated Users (fixes 42501 permission denied)
-- ============================================================================

grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.calendar_events,
  public.tasks,
  public.projects,
  public.transactions,
  public.budgets,
  public.financial_accounts,
  public.habits,
  public.goals,
  public.workspace_suggestions,
  public.notifications,
  public.audit_logs
to authenticated;

grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- ============================================================================
-- Row Level Security (RLS) Policies: users can only access their own rows
-- ============================================================================

alter table public.profiles enable row level security;
drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile"
  on public.profiles
  for all
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

alter table public.calendar_events enable row level security;
drop policy if exists "Users manage own calendar_events" on public.calendar_events;
create policy "Users manage own calendar_events"
  on public.calendar_events
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.tasks enable row level security;
drop policy if exists "Users manage own tasks" on public.tasks;
create policy "Users manage own tasks"
  on public.tasks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.projects enable row level security;
drop policy if exists "Users manage own projects" on public.projects;
create policy "Users manage own projects"
  on public.projects
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.transactions enable row level security;
drop policy if exists "Users manage own transactions" on public.transactions;
create policy "Users manage own transactions"
  on public.transactions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.budgets enable row level security;
drop policy if exists "Users manage own budgets" on public.budgets;
create policy "Users manage own budgets"
  on public.budgets
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.financial_accounts enable row level security;
drop policy if exists "Users manage own financial_accounts" on public.financial_accounts;
create policy "Users manage own financial_accounts"
  on public.financial_accounts
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.habits enable row level security;
drop policy if exists "Users manage own habits" on public.habits;
create policy "Users manage own habits"
  on public.habits
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.goals enable row level security;
drop policy if exists "Users manage own goals" on public.goals;
create policy "Users manage own goals"
  on public.goals
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.workspace_suggestions enable row level security;
drop policy if exists "Users manage own workspace_suggestions" on public.workspace_suggestions;
create policy "Users manage own workspace_suggestions"
  on public.workspace_suggestions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.notifications enable row level security;
drop policy if exists "Users manage own notifications" on public.notifications;
create policy "Users manage own notifications"
  on public.notifications
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.audit_logs enable row level security;
drop policy if exists "Users manage own audit_logs" on public.audit_logs;
create policy "Users manage own audit_logs"
  on public.audit_logs
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Notify PostgREST to reload schema and permissions cache
notify pgrst, 'reload schema';
