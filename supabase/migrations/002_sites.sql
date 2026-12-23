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
