import { Chip, Spinner, Typography } from '@heroui/react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { env } from '@/lib/env'

function isLocal(url: string) {
  const host = new URL(url).hostname
  return host === '127.0.0.1' || host === 'localhost'
}

export function ConnectionStatus() {
  const { user, profile } = useAuth()
  const health = useQuery({
    queryKey: ['supabase-health'],
    retry: false,
    queryFn: async () => {
      const res = await fetch(`${env.supabaseUrl}/auth/v1/health`, {
        headers: { apikey: env.supabaseKey },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return true
    },
  })

  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-[max-content_1fr] sm:gap-x-6">
      <dt className="text-muted">Backend</dt>
      <dd className="flex flex-wrap items-center gap-2">
        {health.isPending && <Spinner size="sm" aria-label="Checking connection" />}
        {health.isSuccess && <Chip color="success">Connected</Chip>}
        {health.isError && <Chip color="danger">Unreachable</Chip>}
        <Typography.Code>{env.supabaseUrl}</Typography.Code>
        <span className="text-muted">({isLocal(env.supabaseUrl) ? 'local' : 'hosted'})</span>
      </dd>
      {health.isError && isLocal(env.supabaseUrl) && (
        <>
          <dt />
          <dd className="text-muted">
            Is the local stack running? Try <Typography.Code>npm run db:start</Typography.Code>.
          </dd>
        </>
      )}
      <dt className="text-muted">Account</dt>
      <dd>
        {user ? (
          <>
            {user.email} · role <strong>{profile?.role ?? '…'}</strong>
          </>
        ) : (
          'Not signed in'
        )}
      </dd>
    </dl>
  )
}
