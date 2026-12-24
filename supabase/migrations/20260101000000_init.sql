-- =============================================================================
-- Initial schema: profiles + roles, the admin allowlist, and storage rules.
--
-- Security model (read docs/security.md):
--   * Every table in `public` has Row Level Security (RLS) enabled.
--   * Tables are NOT exposed to the API automatically (auto_expose_new_tables = false),
--     so every table needs explicit GRANTs below. No grant = no API access.
--   * A user's role lives in `profiles.role`. Users can never change their own role:
--     the column is not granted for UPDATE. Roles change in exactly two ways:
--       1. `admin_allowlist`: emails listed there are admins (bootstrap your first admin
--          with `npm run admin:add -- you@example.com`; works before or after sign-up).
--       2. `set_user_role()`: an admin (with 2FA) promotes/demotes OTHER users in the app.
--   * Admin powers require a session verified with two-factor auth (aal2). A
--     stolen admin password alone cannot change roles or moderate content.
--   * SECURITY DEFINER functions pin `search_path = ''` and fully qualify names.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Roles
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('user', 'admin');

-- -----------------------------------------------------------------------------
-- Profiles: one row per auth user, created automatically on sign-up.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  avatar_path  text check (char_length(avatar_path) <= 512),
  role         public.app_role not null default 'user',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.profiles is 'Public profile and app role for each auth user.';

alter table public.profiles enable row level security;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Returns the current user's role. SECURITY DEFINER so it can read profiles
-- without recursing through profiles' own RLS policies.
create function public.current_user_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

-- True only for admins whose CURRENT session passed two-factor verification.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.current_user_role() = 'admin' and (select auth.jwt() ->> 'aal') = 'aal2',
    false
  );
$$;

revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_admin() to authenticated;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Admin allowlist: the ONLY way to create admins outside the app. Not exposed to
-- the API (no grants); manage it with `npm run admin:add|remove|list`.
-- -----------------------------------------------------------------------------
create table public.admin_allowlist (
  email      text primary key check (email = lower(email) and email like '%_@_%'),
  created_at timestamptz not null default now()
);
alter table public.admin_allowlist enable row level security;
revoke all on public.admin_allowlist from anon, authenticated;

-- Adding an email promotes that user right away if they already signed up;
-- removing it demotes them back to 'user'.
create function public.sync_admin_allowlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles p set role = 'admin'
    from auth.users u
    where u.id = p.id and lower(u.email) = new.email;
  elsif tg_op = 'DELETE' then
    update public.profiles p set role = 'user'
    from auth.users u
    where u.id = p.id and lower(u.email) = old.email and p.role = 'admin';
  end if;
  return null;
end;
$$;
revoke execute on function public.sync_admin_allowlist() from public, anon, authenticated;

create trigger admin_allowlist_sync
after insert or delete on public.admin_allowlist
for each row execute function public.sync_admin_allowlist();

create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- Create a profile row whenever a new auth user signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)), 80),
    case when exists (select 1 from public.admin_allowlist a where a.email = lower(new.email))
         then 'admin'::public.app_role else 'user'::public.app_role end
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Admin-only: change another user's role.
create function public.set_user_role(target_user uuid, new_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only admins with two-factor verification can change roles'
      using errcode = '42501';
  end if;
  if target_user = (select auth.uid()) and new_role <> 'admin' then
    raise exception 'admins cannot demote themselves' using errcode = '42501';
  end if;
  update public.profiles set role = new_role where id = target_user;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.set_user_role(uuid, public.app_role) from public, anon;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated;

-- -----------------------------------------------------------------------------
-- Profiles: grants + policies
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
-- Column-level grant: users may edit these columns only. `role` is deliberately absent.
grant update (display_name, avatar_path) on public.profiles to authenticated;

create policy "profiles: signed-in users can read"
on public.profiles for select
to authenticated
using (true);

create policy "profiles: users update their own"
on public.profiles for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Storage: private `user-files` bucket. Objects must be stored under
-- `<user id>/...`; each user can only touch their own folder.
-- The bucket itself is declared in supabase/config.jsonc (local) and created
-- here too so hosted projects get it from `supabase db push`.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-files', 'user-files', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "user-files: read own folder"
on storage.objects for select
to authenticated
using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "user-files: upload to own folder"
on storage.objects for insert
to authenticated
with check (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "user-files: update own folder"
on storage.objects for update
to authenticated
using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "user-files: delete own folder"
on storage.objects for delete
to authenticated
using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
