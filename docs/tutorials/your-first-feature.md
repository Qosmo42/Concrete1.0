# Your first feature: a private task list

In this tutorial you will add a task list where each person sees only their own tasks. You will
build it end to end: a table, the rules for who may read and change it, tests that prove those
rules, data hooks, and a page. Every feature you build on this template follows the same five
steps.

Before you start, finish [Getting started](getting-started.md) and have `npm run db:start` running.

## 1. Create the table and its rules

```bash
npm run db:new-migration add_tasks
```

This creates an empty file `supabase/migrations/<timestamp>_add_tasks.sql`. Paste in:

```sql
create table public.tasks (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  done       boolean not null default false,
  created_at timestamptz not null default now()
);
create index tasks_owner_id_idx on public.tasks (owner_id);

-- 1. Turn on Row Level Security: with no policies, nobody can read or write anything.
alter table public.tasks enable row level security;

-- 2. Grant only what the app needs. New tables have NO API access until you grant it.
--    Signed-out visitors (anon) get nothing. Only `title` and `done` can be updated.
grant select, insert, delete on public.tasks to authenticated;
grant update (title, done) on public.tasks to authenticated;

-- 3. One policy per operation: you can only touch your own tasks.
create policy "tasks: owners read"
on public.tasks for select to authenticated
using (owner_id = (select auth.uid()));

create policy "tasks: owners create"
on public.tasks for insert to authenticated
with check (owner_id = (select auth.uid()));

create policy "tasks: owners update"
on public.tasks for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "tasks: owners delete"
on public.tasks for delete to authenticated
using (owner_id = (select auth.uid()));
```

Notice that `owner_id` defaults to the signed-in user and isn't in the update grant, so nobody can
create a task for someone else or move a task to another account.

Apply it and regenerate the TypeScript types:

```bash
npm run db:reset    # rebuilds the local database from all migrations + seed data
npm run db:types    # updates src/lib/database.types.ts with the new table
```

## 2. Prove the rules with tests

Create `supabase/tests/database/tasks.test.sql`:

```sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- Fixtures, created before switching to a normal user.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'alice@test.local'),
  ('22222222-2222-4222-8222-222222222222', 'bob@test.local');
insert into public.tasks (id, owner_id, title) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'alice task');

-- Act as Bob.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.tasks (title) values ('bob task') $$,
  'bob can add his own task');

select throws_ok(
  $$ insert into public.tasks (owner_id, title)
     values ('11111111-1111-4111-8111-111111111111', 'sneaky') $$,
  '42501', null, 'bob cannot add a task for alice');

select is((select count(*)::int from public.tasks), 1,
  'bob sees only his own task');

update public.tasks set done = true where id = 'aaaaaaaa-0000-4000-8000-000000000001';
delete from public.tasks where id = 'aaaaaaaa-0000-4000-8000-000000000001';

select throws_ok(
  $$ update public.tasks set owner_id = '11111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'nobody can move a task to another account');

-- Back to the superuser to check that Alice's task was untouched.
reset role;
select is((select done from public.tasks where id = 'aaaaaaaa-0000-4000-8000-000000000001'), false,
  'bob cannot change alice''s task');
select is((select count(*)::int from public.tasks where owner_id = '11111111-1111-4111-8111-111111111111'), 1,
  'bob cannot delete alice''s task');

select * from finish();
rollback;
```

Run all database tests:

```bash
npm run db:test
```

Every test should pass. Try breaking a rule on purpose: change the read policy to
`using (true)`, run `npm run db:reset && npm run db:test`, and watch "bob sees only his own task"
fail. Then put it back.

## 3. Add data hooks

Create `src/features/tasks/api.ts`. One hook per read, one per write; writes refresh the reads:

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase, type Tables } from '@/lib/supabase'

export type Task = Tables<'tasks'>

const key = ['tasks'] as const

export function useTasks() {
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      // No filter needed: the read policy only returns your own tasks.
      const { data, error } = await supabase.from('tasks').select('*').order('created_at')
      if (error) throw error
      return data
    },
  })
}

export function useAddTask() {
  const qc = useQueryClient()
  return useMutation({
    // owner_id is filled in by the database and checked by the policy.
    mutationFn: async (title: string) => {
      const { error } = await supabase.from('tasks').insert({ title })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useSetDone() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      const { error } = await supabase.from('tasks').update({ done }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}
```

## 4. Build the page

Create `src/features/tasks/TasksPage.tsx`:

```tsx
import { useState } from 'react'
import { Button, Card, Checkbox, Form, Input, Label, TextField, Typography } from '@heroui/react'
import { ErrorAlert } from '@/components/ErrorAlert'
import { useAddTask, useSetDone, useTasks } from './api'

export function TasksPage() {
  const tasks = useTasks()
  const add = useAddTask()
  const setDone = useSetDone()
  const [title, setTitle] = useState('')

  return (
    <section className="space-y-4">
      <Typography.Heading level={1}>Tasks</Typography.Heading>
      <Form
        className="flex flex-row items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add.mutate(title, { onSuccess: () => setTitle('') })
        }}
      >
        <TextField value={title} onChange={setTitle} maxLength={200} className="grow">
          <Label>New task</Label>
          <Input />
        </TextField>
        <Button type="submit" isDisabled={!title.trim() || add.isPending}>
          Add
        </Button>
      </Form>
      {(tasks.error || add.error || setDone.error) && (
        <ErrorAlert error={tasks.error ?? add.error ?? setDone.error} />
      )}
      <Card>
        <Card.Content className="space-y-2">
          {tasks.data?.length === 0 && <Typography.Paragraph>No tasks yet.</Typography.Paragraph>}
          {tasks.data?.map((t) => (
            // The title is rendered as text: React escapes it, so it can never inject HTML.
            <Checkbox
              key={t.id}
              className="flex flex-row items-center gap-2"
              isSelected={t.done}
              onChange={(done) => setDone.mutate({ id: t.id, done })}
            >
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Checkbox.Content>
                <Label>{t.title}</Label>
              </Checkbox.Content>
            </Checkbox>
          ))}
        </Card.Content>
      </Card>
    </section>
  )
}
```

Add the route in `src/App.tsx`, next to the other lazy pages:

```tsx
const TasksPage = lazy(() =>
  import('@/features/tasks/TasksPage').then((m) => ({ default: m.TasksPage })),
)

// inside <Route element={<Layout />}>:
<Route
  path="tasks"
  element={
    <RequireAuth>
      <TasksPage />
    </RequireAuth>
  }
/>
```

And a link for signed-in users in `src/components/Layout.tsx`, next to **Profile**:

```tsx
<NavItem href="/tasks">Tasks</NavItem>
```

`RequireAuth` sends signed-out visitors to the sign-in page. That's for convenience: even without
it, the policies would return no tasks.

Sign in as `user@example.com`, open **Tasks** and add a few. Then sign in as `admin@example.com`:
the list is empty, because tasks are private even from admins.

## 5. Check and commit

```bash
npm run check       # lint, type-check, formatting, unit tests
npm run db:test     # database rules
git checkout -b feat/tasks
git add -A && git commit -m "Add tasks"
```

When you have a hosted project, `npx supabase db push` applies the new migration to it.

## What you learned

- A **migration** defines the table _and_ its security rules, in one reviewed file.
- **Grants** decide which operations and columns exist at all; **policies** decide which rows.
- **pgTAP tests** prove both what is allowed and what is refused.
- The frontend only needs query hooks and a page; it never decides who may do what.

Variations to try:

- **Shared with everyone**: add an `is_public` column and a second read policy
  `using (is_public)` granted to `anon, authenticated`.
- **Admins can moderate**: add `or (select public.is_admin())` to the delete policy.
  `is_admin()` already requires two-factor.

For code that must run on a server (secret API keys, payments, email), see
[Add server-side code](../how-to/add-server-side-code.md).
