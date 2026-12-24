#!/usr/bin/env node
// Manage the admin allowlist: the one supported way to create admins outside the app.
//
//   npm run admin:add    -- you@example.com            # local database
//   npm run admin:add    -- you@example.com --remote   # your linked hosted project
//   npm run admin:remove -- you@example.com [--remote]
//   npm run admin:list   [-- --remote]
//   npm run admin:reset-2fa -- you@example.com [--remote]  # lost authenticator: remove factors
//
// Adding an email makes that person an admin immediately if they already signed up,
// or the moment they sign up. Admins still need two-factor auth to use admin features.
// After the first admin exists, promote others from the in-app Users page instead.
import { spawnSync } from 'node:child_process'

const [action, ...rest] = process.argv.slice(2)
const remote = rest.includes('--remote')
const email = rest
  .find((a) => !a.startsWith('--'))
  ?.trim()
  .toLowerCase()

// Strict format check. It also guarantees the value contains no quotes, so it is safe to
// place inside the SQL string literal below.
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/

function usage(msg) {
  if (msg) console.error(`Error: ${msg}\n`)
  console.error(
    'Usage: npm run admin:add|admin:remove|admin:reset-2fa -- <email> [--remote]\n       npm run admin:list [-- --remote]',
  )
  process.exit(1)
}

let sql
if (action === 'add' || action === 'remove' || action === 'reset-2fa') {
  if (!email || !EMAIL.test(email)) usage('a valid email address is required')
  sql = {
    add: `insert into public.admin_allowlist (email) values ('${email}') on conflict do nothing;`,
    remove: `delete from public.admin_allowlist where email = '${email}';`,
    // Removes the person's authenticator(s) and signs them out everywhere, so they must sign in
    // again and set up a new authenticator before admin features work.
    'reset-2fa': `with u as (select id from auth.users where lower(email) = '${email}'),
                       f as (delete from auth.mfa_factors where user_id in (select id from u) returning 1),
                       s as (delete from auth.sessions where user_id in (select id from u) returning 1)
                  select (select count(*) from u) as users_found,
                         (select count(*) from f) as factors_removed,
                         (select count(*) from s) as sessions_ended;`,
  }[action]
} else if (action === 'list') {
  sql = `select a.email, (p.id is not null) as signed_up, coalesce(p.role::text, '-') as role
         from public.admin_allowlist a
         left join auth.users u on lower(u.email) = a.email
         left join public.profiles p on p.id = u.id
         order by a.email;`
} else {
  usage()
}

const args = ['supabase', 'db', 'query', sql]
if (remote) args.push('--remote')
const result = spawnSync('npx', args, { stdio: 'inherit' })
if (result.status !== 0) {
  console.error(
    remote
      ? '\nCould not reach the hosted project. Run `npx supabase login` and `npx supabase link` first.'
      : '\nCould not reach the local database. Is it running? Try `npm run db:start`.',
  )
  process.exit(result.status ?? 1)
}
if (action === 'add' || action === 'remove') {
  console.log(
    `\n${action === 'add' ? 'Added' : 'Removed'} ${email} ${remote ? '(hosted)' : '(local)'}.`,
  )
  if (action === 'add')
    console.log('They will be asked to set up two-factor auth when they open admin pages.')
}
