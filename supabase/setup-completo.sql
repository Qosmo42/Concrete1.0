-- 3Sure · Painel dos Sócios — SETUP COMPLETO (cole tudo no SQL Editor do Supabase e clique em Run)

-- ============================================================
-- 3Sure · Painel dos Sócios — estrutura do banco (Supabase)
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- ============================================================

-- Quem pode acessar: somente os 3 sócios
create or replace function public.is_partner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') in (
    'guilhermeabpeixoto@gmail.com',
    'zimmermanneduardo10@gmail.com',
    'jotaparena@gmail.com'
  );
$$;

-- Bloqueia o cadastro de qualquer e-mail que não seja de um sócio
create or replace function public.only_partners_signup()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if lower(new.email) not in (
    'guilhermeabpeixoto@gmail.com',
    'zimmermanneduardo10@gmail.com',
    'jotaparena@gmail.com'
  ) then
    raise exception 'Cadastro restrito aos sócios da 3Sure';
  end if;
  return new;
end;
$$;

drop trigger if exists only_partners_signup on auth.users;
create trigger only_partners_signup
  before insert on auth.users
  for each row execute function public.only_partners_signup();

-- ---------------- Tabelas ----------------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  name text not null,
  contact_name text default '',
  segment text default '',
  phone text default '',
  email text default '',
  instagram text default '',
  city text default '',
  services text[] not null default '{}',
  monthly_fee numeric(12,2) not null default 0,
  setup_fee numeric(12,2) not null default 0,
  start_date date,
  billing_day int check (billing_day between 1 and 31),
  status text not null default 'ativo' check (status in ('ativo','pausado','encerrado')),
  site_url text default '',
  owner text,
  notes text default ''
);

create table if not exists public.nfc_sales (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  client_id uuid references public.clients(id) on delete set null,
  customer_name text not null,
  date date not null default current_date,
  quantity int not null default 1 check (quantity > 0),
  model text not null default 'google',
  unit_price numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0,
  payment_status text not null default 'pago' check (payment_status in ('pago','pendente')),
  payment_method text default 'Pix',
  seller text,
  notes text default ''
);

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  title text not null,
  description text default '',
  category text not null default 'outro',
  status text not null default 'nova' check (status in ('nova','avaliando','aprovada','feita','arquivada')),
  pinned boolean not null default false,
  votes text[] not null default '{}',
  remind_on date
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  title text not null,
  description text default '',
  due_date date,
  due_time time,
  assignee text,
  priority text not null default 'media' check (priority in ('baixa','media','alta')),
  category text default '',
  done boolean not null default false,
  done_at timestamptz
);

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  type text not null check (type in ('entrada','saida')),
  description text not null,
  category text default '',
  amount numeric(12,2) not null default 0,
  due_date date not null,
  paid boolean not null default false,
  recurring boolean not null default false,
  recurring_end date,
  parent_id text,
  client_id uuid references public.clients(id) on delete set null
);

create table if not exists public.investments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  title text not null,
  description text default '',
  target_amount numeric(12,2) not null default 0,
  saved_amount numeric(12,2) not null default 0,
  target_date date,
  priority text not null default 'media' check (priority in ('baixa','media','alta')),
  status text not null default 'planejado' check (status in ('planejado','juntando','realizado'))
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  business text not null,
  segment text default '',
  contact_name text default '',
  phone text default '',
  instagram text default '',
  stage text not null default 'novo' check (stage in ('novo','contatado','respondeu','proposta','fechado','perdido')),
  estimated_value numeric(12,2) not null default 0,
  next_action_date date,
  owner text,
  notes text default ''
);

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  actor text not null,
  action text not null,
  entity text not null,
  label text default ''
);

create table if not exists public.settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  key text not null unique,
  value text not null default ''
);

create index if not exists tasks_due_idx on public.tasks (due_date) where not done;
create index if not exists nfc_sales_date_idx on public.nfc_sales (date);
create index if not exists finance_due_idx on public.finance_entries (due_date);
create index if not exists activity_created_idx on public.activity (created_at desc);

-- ---------------- Segurança (RLS) ----------------
do $$
declare t text;
begin
  foreach t in array array['clients','nfc_sales','ideas','tasks','finance_entries','investments','leads','activity','settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "socios" on public.%I', t);
    execute format('create policy "socios" on public.%I for all to authenticated using (public.is_partner()) with check (public.is_partner())', t);
  end loop;
end $$;

-- ---------------- Tempo real (os 3 veem as mudanças na hora) ----------------
do $$
declare t text;
begin
  foreach t in array array['clients','nfc_sales','ideas','tasks','finance_entries','investments','leads','activity','settings']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Valores iniciais de configuração (podem ser alterados pelo painel)
insert into public.settings (key, value) values
  ('meta_mrr', '0'), ('reserva_minima', '0'), ('saldo_atual', '0')
on conflict (key) do nothing;

-- Aba "Sites": cada projeto com site do cliente, painel do cliente e painel administrativo
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  name text not null,
  client_id uuid references public.clients(id) on delete set null,
  segment text default '',
  status text not null default 'prototipo'
    check (status in ('prototipo','desenvolvimento','aprovacao','no_ar','pausado')),
  site_url text default '',
  client_panel_url text default '',
  admin_panel_url text default '',
  repo_url text default '',
  owner text,
  notes text default ''
);

alter table public.sites enable row level security;
drop policy if exists "socios" on public.sites;
create policy "socios" on public.sites for all to authenticated
  using (public.is_partner()) with check (public.is_partner());

do $$ begin
  alter publication supabase_realtime add table public.sites;
exception when duplicate_object then null; end $$;

-- ---------------- Permissões (necessário em projetos novos do Supabase) ----------------
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete
  on all tables in schema public to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;

grant execute on function public.is_partner() to authenticated;
