-- ELECTRICIAN PRO – Supabase schema. Apply once in Supabase > SQL Editor.
-- Rules: ids are client-generated UUIDs (upsert => no duplicates when syncing);
-- every row belongs to one user and is protected by Row Level Security;
-- `synced_at` is set by the SERVER on every write so devices that were offline can still pull each other's changes.

create extension if not exists "pgcrypto";

create or replace function public.touch_synced_at() returns trigger language plpgsql as $$
begin new.synced_at := now(); return new; end $$;

create table public.user_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  lang text not null default 'ro' check (lang in ('ro','fr')),
  theme text not null default 'dark' check (theme in ('dark','light')),
  reminders jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);

create table public.time_entries (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  work_date date not null,
  chantier text not null default '',
  green_arrival time, green_departure time, chantier_arrival time, chantier_departure time, end_of_day time,
  break_min integer not null default 0 check (break_min >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  synced_at timestamptz not null default now()
);
create index on public.time_entries (user_id, work_date);
create index on public.time_entries (user_id, synced_at);

-- one preparation per user and working day (chantier name + notes)
create table public.preps (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  for_date date not null,
  chantier text not null default '',
  notes text not null default '',
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  primary key (user_id, for_date)
);

-- materials, tools and documents to bring (kind), belonging to a preparation day
-- Project created before item notifications existed? Run only:  alter table public.prep_items add column if not exists remind_at timestamptz;
create table public.prep_items (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null check (kind in ('material','tool','doc')),
  for_date date not null,
  name text not null,
  quantity integer check (quantity is null or quantity > 0),            -- optional
  quantity_unit text check (quantity_unit in ('pcs','package')),        -- pieces or packages only, by design
  prepared boolean not null default false,
  remind_at timestamptz,                                                -- optional one-off notification
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  synced_at timestamptz not null default now(),
  check ((quantity is null) = (quantity_unit is null)),
  check (kind = 'material' or quantity is null),
  foreign key (user_id, for_date) references public.preps (user_id, for_date) on delete cascade
);
create index on public.prep_items (user_id, for_date);
create index on public.prep_items (user_id, synced_at);

create table public.saved_lists (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null check (kind in ('material','tool','doc')),
  name text not null,
  items jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

-- Files (job documents, manuals). Binary files go to Storage bucket "documents" (create it, private).
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null, storage_path text not null,
  created_at timestamptz not null default now()
);

-- Row Level Security + server-side synced_at trigger on every table
do $$
declare t text;
begin
  foreach t in array array['user_settings','time_entries','preps','prep_items','saved_lists','documents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner all" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
  foreach t in array array['user_settings','time_entries','preps','prep_items','saved_lists'] loop
    execute format('create trigger touch before insert or update on public.%I for each row execute function public.touch_synced_at()', t);
  end loop;
end $$;

-- Storage policy for the private "documents" bucket: each user only touches the folder named after their user id.
-- (Create the bucket in the dashboard first.)
create policy "documents owner" on storage.objects for all to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
