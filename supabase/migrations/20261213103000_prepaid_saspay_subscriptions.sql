begin;

create extension if not exists pg_cron;

alter table public.member_entitlements
  add column if not exists current_period_end timestamptz;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  sas_pay_transaction_id text unique,
  idempotency_key text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_id text not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (char_length(currency) between 3 and 8),
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly', 'one_time')),
  status text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  provider text not null default 'saspay',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists payments_user_offer_created_idx
  on public.payments (user_id, offer_id, created_at desc);

alter table public.payments enable row level security;
drop policy if exists "Members can read their own payments" on public.payments;
create policy "Members can read their own payments"
  on public.payments for select to authenticated
  using (user_id = auth.uid());
revoke insert, update, delete, truncate, references, trigger on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
grant all on public.payments to service_role;

create or replace function public.confirm_saspay_membership_payment(
  p_sas_pay_transaction_id text,
  p_provider_amount numeric,
  p_provider_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments%rowtype;
  v_cycle text;
  v_company_id text;
  v_period_end timestamptz;
  v_existing_end timestamptz;
  v_existing_status text;
  v_now timestamptz := now();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_payment
  from public.payments
  where sas_pay_transaction_id = p_sas_pay_transaction_id
  for update;

  if not found then
    raise exception 'payment attempt not found';
  end if;

  if v_payment.status = 'success' then
    select current_period_end into v_existing_end
    from public.member_entitlements
    where member_id = v_payment.user_id and offer_id = v_payment.offer_id;
    return jsonb_build_object('applied', false, 'current_period_end', v_existing_end);
  end if;

  if v_payment.status <> 'pending' then
    raise exception 'payment attempt is not pending';
  end if;
  if p_provider_amount is null or abs(v_payment.amount - p_provider_amount) > 0.01 then
    raise exception 'provider amount does not match payment attempt';
  end if;
  if upper(coalesce(p_provider_currency, '')) <> upper(v_payment.currency) then
    raise exception 'provider currency does not match payment attempt';
  end if;

  select billing_cycle, company_id into v_cycle, v_company_id
  from public.offers
  where id::text = v_payment.offer_id and status = 'active';
  if not found then
    raise exception 'offer is no longer available';
  end if;
  if v_payment.billing_cycle = 'one_time' then
    if v_cycle <> 'one_time' then raise exception 'offer billing cycle mismatch'; end if;
  elsif v_payment.billing_cycle not in ('monthly', 'yearly') or v_cycle = 'one_time' then
    raise exception 'offer billing cycle mismatch';
  end if;

  -- Serialize confirmations for the same member and offer so simultaneous,
  -- distinct payments extend from each other rather than overwriting each other.
  perform pg_advisory_xact_lock(hashtextextended(v_payment.user_id::text || ':' || v_payment.offer_id, 0));

  select current_period_end, status into v_existing_end, v_existing_status
  from public.member_entitlements
  where member_id = v_payment.user_id and offer_id = v_payment.offer_id
  for update;

  if v_payment.billing_cycle = 'monthly' then
    v_period_end := (case
      when v_existing_status = 'paid' and v_existing_end > v_now - interval '2 days' then v_existing_end
      else v_now
    end) + interval '30 days';
  elsif v_payment.billing_cycle = 'yearly' then
    v_period_end := (case
      when v_existing_status = 'paid' and v_existing_end > v_now - interval '2 days' then v_existing_end
      else v_now
    end) + interval '365 days';
  else
    v_period_end := null;
  end if;

  insert into public.member_entitlements (
    member_id, offer_id, status, granted_at, provider, provider_reference,
    metadata, current_period_end
  ) values (
    v_payment.user_id, v_payment.offer_id, 'paid', v_now, 'saspay',
    v_payment.sas_pay_transaction_id,
    jsonb_build_object(
      'company_id', v_company_id,
      'currency', v_payment.currency,
      'gross_amount', v_payment.amount,
      'verified_at', v_now
    ),
    v_period_end
  )
  on conflict (member_id, offer_id) do update set
    status = 'paid',
    granted_at = excluded.granted_at,
    provider = 'saspay',
    provider_reference = excluded.provider_reference,
    metadata = coalesce(public.member_entitlements.metadata, '{}'::jsonb) || excluded.metadata,
    current_period_end = excluded.current_period_end;

  update public.payments
  set status = 'success', updated_at = v_now, confirmed_at = v_now
  where id = v_payment.id and status = 'pending';

  return jsonb_build_object('applied', true, 'current_period_end', v_period_end);
end;
$$;

revoke all on function public.confirm_saspay_membership_payment(text, numeric, text) from public, anon, authenticated;
grant execute on function public.confirm_saspay_membership_payment(text, numeric, text) to service_role;

create table if not exists public.subscription_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_id text not null,
  period_end timestamptz not null,
  reminder_days smallint not null check (reminder_days in (3, 1)),
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, offer_id, period_end, reminder_days)
);

create index if not exists subscription_notifications_user_created_idx
  on public.subscription_notifications (user_id, created_at desc);

alter table public.subscription_notifications enable row level security;
drop policy if exists "Members can read their subscription notifications" on public.subscription_notifications;
create policy "Members can read their subscription notifications"
  on public.subscription_notifications for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "Members can mark their subscription notifications read" on public.subscription_notifications;
create policy "Members can mark their subscription notifications read"
  on public.subscription_notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and read_at is not null);
revoke insert, update, delete, truncate, references, trigger on public.subscription_notifications from anon, authenticated;
grant select, update (read_at) on public.subscription_notifications to authenticated;
grant all on public.subscription_notifications to service_role;

create or replace function public.create_subscription_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer := 0;
begin
  with due as (
    select e.member_id as user_id,
           e.offer_id,
           e.current_period_end as period_end,
           (e.current_period_end::date - current_date)::smallint as reminder_days,
           coalesce(nullif(o.title, ''), nullif(o.name, ''), 'votre abonnement') as offer_name
    from public.member_entitlements e
    join public.offers o on o.id::text = e.offer_id
    where e.status = 'paid'
      and e.current_period_end is not null
      and e.current_period_end > now()
      and (e.current_period_end::date - current_date) in (3, 1)
  ), inserted as (
    insert into public.subscription_notifications (
      user_id, offer_id, period_end, reminder_days, title, message
    )
    select user_id, offer_id, period_end, reminder_days,
           'Renouvellement à prévoir',
           'Votre accès à « ' || offer_name || ' » se termine dans ' || reminder_days ||
             case when reminder_days = 1 then ' jour.' else ' jours.' end ||
             ' Le paiement est manuel : pensez à renouveler avant cette date.'
    from due
    on conflict (user_id, offer_id, period_end, reminder_days) do nothing
    returning 1
  )
  select count(*)::integer into v_inserted from inserted;
  return v_inserted;
end;
$$;

revoke all on function public.create_subscription_reminders() from public, anon, authenticated;
grant execute on function public.create_subscription_reminders() to service_role;

-- Supabase Cron exécute chaque matin la génération de rappels; la contrainte
-- unique ci-dessus rend les exécutions répétées inoffensives.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule('subscription-reminders-daily')
      where exists (select 1 from cron.job where jobname = 'subscription-reminders-daily');
    perform cron.schedule(
      'subscription-reminders-daily',
      '15 8 * * *',
      'select public.create_subscription_reminders();'
    );
  end if;
end;
$$;

commit;
