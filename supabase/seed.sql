-- =============================================================================
-- LOCAL DEVELOPMENT SEED DATA ONLY.
-- Runs on `supabase db reset` against your local stack. It is never applied by
-- `supabase db push`, so these users will not exist in a hosted project.
--
--   admin@example.com / password123   (role: admin)
--   user@example.com  / password123   (role: user)
-- =============================================================================

-- Local admin comes from the allowlist, exactly like a real deployment.
insert into public.admin_allowlist (email) values ('admin@example.com');

do $$
declare
  admin_id uuid := '00000000-0000-4000-8000-000000000001';
  user_id  uuid := '00000000-0000-4000-8000-000000000002';
  u record;
begin
  for u in
    select * from (values
      (admin_id, 'admin@example.com', 'Admin'),
      (user_id,  'user@example.com',  'Demo User')
    ) as t(id, email, display_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('password123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('display_name', u.display_name), now(), now(),
      '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now()
    );
  end loop;

end $$;
