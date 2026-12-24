import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Form,
  Input,
  Label,
  TextField,
  Typography,
} from '@heroui/react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { ErrorAlert } from '@/components/ErrorAlert'
import { env } from '@/lib/env'
import { safeRedirectPath } from '@/lib/safe-url'
import { supabase } from '@/lib/supabase'

const isLocalBackend = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.supabaseUrl)

type Mode = 'sign-in' | 'sign-up'

export function SignInPage() {
  const { user } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState<Mode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Only same-site paths are accepted, so a crafted link can't redirect users off-site.
  const from = safeRedirectPath((location.state as { from?: unknown } | null)?.from, '/profile')
  if (user) return <Navigate to={from} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const { data, error } =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin },
          })
    setBusy(false)
    if (error) return setError(error)
    if (mode === 'sign-up' && !data.session) {
      setNotice(
        isLocalBackend
          ? 'Check the local test inbox at http://127.0.0.1:54324 for the confirmation link.'
          : 'Check your email for a confirmation link.',
      )
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-4">
      <Typography.Heading level={1}>
        {mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </Typography.Heading>
      <Card>
        <Card.Content>
          <Form className="flex flex-col gap-3" onSubmit={submit}>
            <TextField
              isRequired
              type="email"
              value={email}
              onChange={setEmail}
              autoComplete="email"
            >
              <Label>Email</Label>
              <Input />
              <FieldError />
            </TextField>
            <TextField
              isRequired
              type="password"
              value={password}
              onChange={setPassword}
              minLength={mode === 'sign-up' ? 10 : undefined}
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            >
              <Label>Password</Label>
              <Input />
              {mode === 'sign-up' && (
                <Description>At least 10 characters, with letters and numbers.</Description>
              )}
              <FieldError />
            </TextField>
            <Button type="submit" isDisabled={busy}>
              {mode === 'sign-in' ? 'Sign in' : 'Sign up'}
            </Button>
          </Form>
        </Card.Content>
        <Card.Footer>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          >
            {mode === 'sign-in' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
          </Button>
        </Card.Footer>
      </Card>
      {error && <ErrorAlert error={error} />}
      {notice && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{notice}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {isLocalBackend && (
        <Typography.Paragraph size="sm" color="muted">
          Local test users: <Typography.Code>admin@example.com</Typography.Code> /{' '}
          <Typography.Code>user@example.com</Typography.Code>, password{' '}
          <Typography.Code>password123</Typography.Code>. These only exist in your local database.
        </Typography.Paragraph>
      )}
    </section>
  )
}
