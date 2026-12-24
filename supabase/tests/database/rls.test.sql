-- Row Level Security tests. Run with `npm run db:test` (local stack must be running).
-- Each test runs in a transaction that is rolled back, so nothing persists.
begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser, before switching roles)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'alice@test.local'),
  ('22222222-2222-4222-8222-222222222222', 'bob@test.local');

-- root@ becomes admin through the allowlist (the supported way), before signing up.
delete from public.admin_allowlist;
insert into public.admin_allowlist (email) values ('root@test.local');
insert into auth.users (id, email) values ('33333333-3333-4333-8333-333333333333', 'Root@Test.local');

-- ---------------------------------------------------------------------------
-- 1. Every table in `public` has RLS enabled (guards against forgetting it).
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'every public table has RLS enabled'
);

select is((select role::text from public.profiles where id = '33333333-3333-4333-8333-333333333333'),
  'admin', 'allow-listed email becomes admin at sign-up (case-insensitive)');

insert into auth.users (id, email) values ('44444444-4444-4444-8444-444444444444', 'later@test.local');
insert into public.admin_allowlist (email) values ('later@test.local');
select is((select role::text from public.profiles where id = '44444444-4444-4444-8444-444444444444'),
  'admin', 'allow-listing an existing user promotes them immediately');
delete from public.admin_allowlist where email = 'later@test.local';
select is((select role::text from public.profiles where id = '44444444-4444-4444-8444-444444444444'),
  'user', 'removing them from the allowlist demotes them');

select ok((select count(*) from public.profiles where id in (
  '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')) = 2,
  'sign-up trigger created profiles');

-- ---------------------------------------------------------------------------
-- 2. Anonymous visitors
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok(
  $$ select * from public.profiles $$, '42501', null,
  'anon cannot read profiles');

select throws_ok(
  $$ update public.profiles set display_name = 'x' $$,
  '42501', null, 'anon cannot change profiles');

select throws_ok($$ select * from public.admin_allowlist $$, '42501', null,
  'anon cannot read the admin allowlist');

-- ---------------------------------------------------------------------------
-- 3. Bob (regular user)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.profiles (id) values ('55555555-5555-4555-8555-555555555555') $$,
  '42501', null, 'bob cannot create profiles directly');

select throws_ok(
  $$ delete from public.profiles where id = '11111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'bob cannot delete profiles');

select throws_ok(
  $$ update public.profiles set role = 'admin' where id = '22222222-2222-4222-8222-222222222222' $$,
  '42501', null, 'bob cannot change his own role');

select throws_ok(
  $$ select public.set_user_role('22222222-2222-4222-8222-222222222222', 'admin') $$,
  '42501', null, 'bob cannot call set_user_role');

select throws_ok(
  $$ insert into public.admin_allowlist (email) values ('bob@test.local') $$,
  '42501', null, 'bob cannot add himself to the admin allowlist');

update public.profiles set display_name = 'not alice' where id = '11111111-1111-4111-8111-111111111111';
select lives_ok(
  $$ update public.profiles set display_name = 'Bobby' where id = '22222222-2222-4222-8222-222222222222' $$,
  'bob can rename himself');

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('user-files', '11111111-1111-4111-8111-111111111111/x.png', '22222222-2222-4222-8222-222222222222') $$,
  '42501', null, 'bob cannot upload into alice''s storage folder');

-- ---------------------------------------------------------------------------
-- 4. Admin WITHOUT two-factor (password only, aal1): no admin powers
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal1"}', true);

select throws_ok(
  $$ select public.set_user_role('22222222-2222-4222-8222-222222222222', 'admin') $$,
  '42501', null, 'admin without 2FA cannot change roles');

-- ---------------------------------------------------------------------------
-- 5. Admin WITH two-factor (aal2)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);

select lives_ok(
  $$ select public.set_user_role('22222222-2222-4222-8222-222222222222', 'admin') $$,
  'admin can change roles');

select throws_ok(
  $$ select public.set_user_role('33333333-3333-4333-8333-333333333333', 'user') $$,
  '42501', null, 'admin cannot demote themselves');

-- ---------------------------------------------------------------------------
-- 6. Verify final state as superuser
-- ---------------------------------------------------------------------------
reset role;
select results_eq(
  $$ select display_name, role::text from public.profiles
     where id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')
     order by id $$,
  $$ values ('alice', 'user'), ('Bobby', 'admin') $$,
  'alice''s profile untouched by bob; bob renamed and promoted by admin');

select * from finish();
rollback;
