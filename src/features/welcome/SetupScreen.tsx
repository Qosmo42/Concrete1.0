import { Alert, Typography } from '@heroui/react'
import type { EnvCheck } from '@/lib/env-check'
import { WelcomeContent } from './WelcomeContent'

type Problem = Extract<EnvCheck, { ok: false }>

/** Shown instead of the app when the backend settings are missing or unsafe. */
export function SetupScreen({ problem }: { problem: Problem }) {
  return (
    <WelcomeContent
      status={
        problem.kind === 'secret' ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Refusing to start: a secret key is configured</Alert.Title>
              <Alert.Description>{problem.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : (
          <div className="space-y-3">
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>No backend connected yet</Alert.Title>
                <Alert.Description>
                  The app works once it knows which Supabase to talk to. Nothing is connected by
                  default.
                </Alert.Description>
              </Alert.Content>
            </Alert>
            <Typography.Paragraph size="sm">
              Start the free local backend (needs Docker), then restart the app:
            </Typography.Paragraph>
            <pre className="overflow-x-auto rounded-lg bg-surface-secondary p-3 text-sm">
              <code>
                {'npm run db:start\nnpm run env:local\nnpm run desktop   # or: npm run dev'}
              </code>
            </pre>
            {problem.kind === 'invalid' && (
              <Typography.Paragraph size="sm" color="muted">
                Current settings are invalid: {problem.message}
              </Typography.Paragraph>
            )}
          </div>
        )
      }
    />
  )
}
