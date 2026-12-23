-- ============================================================
-- Notificações no celular (Web Push) — 3Sure
-- Resumo do dia às 7h (Brasília) + aviso quando um sócio cria algo.
--
-- ANTES DE RODAR: troque COLE_A_CHAVE_PRIVADA_VAPID pela chave privada
-- (a chave fica só no banco; não coloque no GitHub).
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Segredos do servidor (ninguém do app consegue ler)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.secrets (key text primary key, value text not null);
insert into private.secrets (key, value) values
  ('cron_key', encode(extensions.gen_random_bytes(32), 'hex')),
  ('vapid_public', 'BL9y2xfGcV3dFa3vgNFUM9IzsLNmpHVcNEmnvDETnWOTgCfZw1360BLkisFTPvlxU_K0TEmKAslhTRQ1E6nBpzc'),
  ('vapid_private', 'COLE_A_CHAVE_PRIVADA_VAPID'),
  ('site_url', 'https://3sure-admin.vercel.app')
on conflict (key) do update set value = excluded.value where private.secrets.key <> 'cron_key';

create or replace function private.secret(k text) returns text
language sql stable security definer set search_path = private as $$ select value from private.secrets where key = k $$;

-- Celulares que ativaram as notificações
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null default lower(auth.jwt() ->> 'email'),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text default ''
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "proprio" on public.push_subscriptions;
create policy "proprio" on public.push_subscriptions for all to authenticated
  using (public.is_partner() and email = lower(auth.jwt() ->> 'email'))
  with check (public.is_partner() and email = lower(auth.jwt() ->> 'email'));
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;

-- Chama o servidor (Vercel) que envia as notificações
create or replace function private.call_push(body jsonb) returns void
language plpgsql security definer set search_path = private, extensions as $$
begin
  perform net.http_post(
    url := private.secret('site_url') || '/api/notificacoes',
    body := body || jsonb_build_object('chave', private.secret('cron_key')),
    headers := '{"content-type":"application/json"}'::jsonb
  );
end $$;

-- Dados que o servidor precisa para montar os avisos (só com a chave certa)
create or replace function public.push_payload(p_key text, p_activity uuid default null, p_email text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_key is null or p_key <> private.secret('cron_key') then
    raise exception 'chave inválida';
  end if;
  return jsonb_build_object(
    'today', d,
    'vapid_public', private.secret('vapid_public'),
    'vapid_private', private.secret('vapid_private'),
    'site_url', private.secret('site_url'),
    'subs', coalesce((select jsonb_agg(to_jsonb(s)) from push_subscriptions s where p_email is null or s.email = lower(p_email)), '[]'),
    'tasks', coalesce((select jsonb_agg(to_jsonb(t)) from tasks t where not t.done and t.due_date is not null and t.due_date <= d + 6), '[]'),
    'leads', coalesce((select jsonb_agg(jsonb_build_object('business', l.business, 'owner', l.owner, 'next_action_date', l.next_action_date))
                       from leads l where l.stage not in ('fechado','perdido') and l.next_action_date is not null and l.next_action_date <= d), '[]'),
    'receivables', coalesce((select jsonb_agg(jsonb_build_object('description', f.description, 'amount', f.amount, 'due_date', f.due_date))
                       from finance_entries f where f.type = 'entrada' and not f.paid and not f.recurring and f.due_date <= d), '[]'),
    'billing', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'monthly_fee', c.monthly_fee, 'owner', c.owner))
                       from clients c where c.status = 'ativo' and c.monthly_fee > 0 and c.billing_day = extract(day from d)), '[]'),
    'ideas', coalesce((select jsonb_agg(jsonb_build_object('title', i.title))
                       from ideas i where i.remind_on = d and i.status not in ('feita','arquivada')), '[]'),
    'activity', (select to_jsonb(a) from activity a where a.id = p_activity)
  );
end $$;
revoke all on function public.push_payload(text, uuid, text) from public;
grant execute on function public.push_payload(text, uuid, text) to anon, authenticated, service_role;

-- Remove celulares que não aceitam mais notificações
create or replace function public.push_forget(p_key text, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_key is null or p_key <> private.secret('cron_key') then raise exception 'chave inválida'; end if;
  delete from push_subscriptions where endpoint = p_endpoint;
end $$;
revoke all on function public.push_forget(text, text) from public;
grant execute on function public.push_forget(text, text) to anon, authenticated, service_role;

-- Botão "Enviar teste" do painel
create or replace function public.push_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_partner() then raise exception 'Somente sócios'; end if;
  perform private.call_push(jsonb_build_object('modo', 'teste', 'email', lower(auth.jwt() ->> 'email')));
end $$;
revoke all on function public.push_test() from public;
grant execute on function public.push_test() to authenticated;

-- Aviso na hora quando um sócio cria algo (venda, cliente, tarefa, site, pré-venda) ou fecha venda
create or replace function public.push_on_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.action in ('criou', 'fechou') and new.entity in ('nfc_sales', 'clients', 'tasks', 'sites', 'leads') then
    perform private.call_push(jsonb_build_object('modo', 'evento', 'activity', new.id));
  end if;
  return new;
end $$;
drop trigger if exists push_on_activity on public.activity;
create trigger push_on_activity after insert on public.activity
  for each row execute function public.push_on_activity();
revoke all on function public.push_on_activity() from public, anon, authenticated;

-- Todo dia às 7h de Brasília (10h UTC)
select cron.unschedule('3sure-resumo-7h') where exists (select 1 from cron.job where jobname = '3sure-resumo-7h');
select cron.schedule('3sure-resumo-7h', '0 10 * * *', $$ select private.call_push(jsonb_build_object('modo', 'diario')) $$);
