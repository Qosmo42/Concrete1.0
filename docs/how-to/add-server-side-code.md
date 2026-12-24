# Add server-side code

Most features need no server code: the app reads and writes tables directly and the database
policies enforce the rules. Use an
[Edge Function](https://supabase.com/docs/guides/functions) (TypeScript, runs on Supabase) when
the app must not do something itself:

- calling another service with a **secret** API key (payments, email, AI)
- receiving **webhooks** from other services
- work that needs the **secret** Supabase key, e.g. deleting a user's auth account

The free plan includes 500,000 function calls a month.

For logic that only touches your own tables, prefer a Postgres function called with
`supabase.rpc(...)`, like `set_user_role` in the first migration. It runs inside the database,
next to the data and its rules.

## Create one

```bash
npx supabase functions new send-welcome
```

`supabase/functions/send-welcome/index.ts`:

```ts
import { createClient } from 'npm:@supabase/supabase-js@2'

Deno.serve(async (req) => {
  // Act as the caller: their JWT comes in the Authorization header, so RLS still applies.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization')! } },
  })
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  // Secrets come from the environment, never from the request or the repository.
  const apiKey = Deno.env.get('EMAIL_API_KEY')
  // ... call the email service with apiKey ...

  return Response.json({ ok: true })
})
```

Call it from the app:

```ts
const { data, error } = await supabase.functions.invoke('send-welcome')
```

## Run, configure, deploy

```bash
npx supabase functions serve                      # local; uses supabase/functions/.env
npx supabase secrets set EMAIL_API_KEY=...        # hosted project
npx supabase functions deploy send-welcome
```

Put local secrets in `supabase/functions/.env`. It is git-ignored by the `.env*` rule; double-check
with `git status` before committing.

## Rules of thumb

- Verify the caller (`auth.getUser()`) unless the function is meant to be public, such as a
  webhook. For webhooks, verify the sender's signature.
- Validate every input: type, length, allowed values.
- Use the secret Supabase key (`SUPABASE_SERVICE_ROLE_KEY`) only when you must bypass RLS, and
  then check permissions yourself.
- Never return raw error details to the client.
