import { Card, Chip, Link, Separator, Typography } from '@heroui/react'
import type { ReactNode } from 'react'
import { isTauri } from '@/lib/platform'

/*
 * The first screen of the template. It deliberately imports NOTHING that talks to
 * Supabase, so it can render even when no backend is configured (see SetupScreen).
 * Replace it with your own landing page when you build on the template.
 */

const FEATURES: { title: string; body: string }[] = [
  {
    title: 'Accounts & roles',
    body: 'Email sign-up and sign-in, sessions, and user / admin roles stored in Postgres.',
  },
  {
    title: 'Security in the database',
    body: 'Row Level Security on every table, explicit grants, and tests that prove who can and cannot see what.',
  },
  {
    title: 'Two-factor for admins',
    body: 'Admin powers only work after authenticator-app verification, so a leaked password is not enough.',
  },
  {
    title: 'Private file storage',
    body: 'Per-user folders, type and size limits enforced by the server, short-lived signed links.',
  },
  {
    title: 'Desktop + web',
    body: 'The same React app runs in a native Tauri window or any browser, with a strict CSP on both.',
  },
  {
    title: 'Tests & CI',
    body: 'Unit tests, database policy tests, lint, type checks, secret scanning, CodeQL and Dependabot.',
  },
]

const NEXT_STEPS: { title: string; doc: string }[] = [
  { title: 'Learn the basics', doc: 'tutorials/getting-started' },
  { title: 'Add your own tables and screens', doc: 'tutorials/your-first-feature' },
  { title: 'Rename the app and replace the icons', doc: 'how-to/rename-the-app' },
  { title: 'Put it online (free tiers)', doc: 'how-to/go-live' },
]

export function WelcomeContent({ status, actions }: { status: ReactNode; actions?: ReactNode }) {
  const platform = isTauri() ? 'Desktop app (Tauri)' : 'Web browser'

  return (
    <div className="space-y-10 py-4">
      <section className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {['Tauri 2', 'React 19', 'TypeScript', 'Tailwind 4', 'HeroUI', 'Supabase'].map((t) => (
            <Chip key={t} size="sm">
              {t}
            </Chip>
          ))}
        </div>
        <Typography.Heading level={1}>Your app starts here.</Typography.Heading>
        <Typography.Paragraph color="muted">
          A secure starter for apps that run in the browser and on the desktop from one codebase.
          Everything below already works locally and costs nothing to run.
        </Typography.Paragraph>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </section>

      <Card>
        <Card.Header>
          <Card.Title>Status</Card.Title>
          <Card.Description>Running in: {platform}</Card.Description>
        </Card.Header>
        <Card.Content>{status}</Card.Content>
      </Card>

      <section className="space-y-4">
        <Typography.Heading level={2}>What&apos;s included</Typography.Heading>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <Card.Header>
                <Card.Title>{f.title}</Card.Title>
                <Card.Description>{f.body}</Card.Description>
              </Card.Header>
            </Card>
          ))}
        </div>
      </section>

      <Separator />

      <section className="space-y-4">
        <Typography.Heading level={2}>Next steps</Typography.Heading>
        <ol className="grid gap-3 sm:grid-cols-2">
          {NEXT_STEPS.map((s, i) => (
            <li key={s.title}>
              <Card>
                <Card.Header>
                  <Card.Title>
                    {i + 1}. {s.title}
                  </Card.Title>
                  <Card.Description>
                    <Link href={`/docs/${s.doc}`}>Read the guide</Link>
                  </Card.Description>
                </Card.Header>
              </Card>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
