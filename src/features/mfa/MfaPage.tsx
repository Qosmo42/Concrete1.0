import { Alert, Button, Card, InputOTP, Spinner, Typography } from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { ErrorAlert } from '@/components/ErrorAlert'
import { safeRedirectPath } from '@/lib/safe-url'
import { supabase } from '@/lib/supabase'

/**
 * Two-factor authentication with an authenticator app (TOTP: 1Password, Google
 * Authenticator, Authy, ...). Free on every Supabase plan.
 *  - No factor yet  -> enroll: scan QR code, enter a code to confirm.
 *  - Factor exists  -> verify: enter the current code to upgrade this session to aal2.
 */
export function MfaPage() {
  const { aal } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()
  const from = safeRedirectPath((location.state as { from?: unknown } | null)?.from, '/')
  const [code, setCode] = useState('')

  const factors = useQuery({
    queryKey: ['mfa-factors'],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors()
      if (error) throw error
      return data
    },
  })
  const verified = factors.data?.totp.find((f) => f.status === 'verified')

  const enroll = useMutation({
    mutationFn: async () => {
      // Remove abandoned, never-verified factors from earlier attempts.
      for (const f of factors.data?.all ?? []) {
        if (f.factor_type === 'totp' && f.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id })
        }
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
      })
      if (error) throw error
      return data
    },
  })

  const verify = useMutation({
    mutationFn: async (factorId: string) => {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
      if (error) throw error
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['mfa-factors'] })
      navigate(from, { replace: true })
    },
    onSettled: () => setCode(''),
  })

  const factorId = verified?.id ?? enroll.data?.id

  return (
    <section className="mx-auto max-w-md space-y-4">
      <Typography.Heading level={1}>Two-factor authentication</Typography.Heading>
      <Typography.Paragraph color="muted">
        Admin features require a code from an authenticator app, so a stolen password alone
        can&apos;t take over an admin account.
      </Typography.Paragraph>

      {aal === 'aal2' && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>This session is verified with two-factor authentication.</Alert.Title>
          </Alert.Content>
        </Alert>
      )}

      {factors.isPending && <Spinner aria-label="Loading" />}
      {factors.error && <ErrorAlert error={factors.error} />}

      {factors.data && !verified && !enroll.data && (
        <Card>
          <Card.Header>
            <Card.Title>Set up an authenticator app</Card.Title>
            <Card.Description>
              You&apos;ll scan a QR code, then enter a 6-digit code.
            </Card.Description>
          </Card.Header>
          <Card.Footer>
            <Button onPress={() => enroll.mutate()} isDisabled={enroll.isPending}>
              Start setup
            </Button>
          </Card.Footer>
        </Card>
      )}

      {enroll.data && !verified && (
        <Card>
          <Card.Header>
            <Card.Title>Scan this QR code</Card.Title>
            <Card.Description>
              Can&apos;t scan? Enter this key manually:{' '}
              <Typography.Code>{enroll.data.totp.secret}</Typography.Code>
            </Card.Description>
          </Card.Header>
          <Card.Content className="flex justify-center">
            <img
              src={enroll.data.totp.qr_code}
              alt="QR code for your authenticator app"
              className="size-48 rounded-lg bg-white p-2"
            />
          </Card.Content>
        </Card>
      )}

      {factorId && aal !== 'aal2' && (
        <Card>
          <Card.Header>
            <Card.Title>Enter the 6-digit code</Card.Title>
          </Card.Header>
          <Card.Content className="flex flex-col items-start gap-3">
            <InputOTP
              maxLength={6}
              value={code}
              onChange={setCode}
              aria-label="Authentication code"
              onComplete={() => verify.mutate(factorId)}
            >
              <InputOTP.Group>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTP.Slot key={i} index={i} />
                ))}
              </InputOTP.Group>
            </InputOTP>
            <Button
              onPress={() => verify.mutate(factorId)}
              isDisabled={code.length !== 6 || verify.isPending}
            >
              Verify
            </Button>
          </Card.Content>
        </Card>
      )}

      {(enroll.error || verify.error) && <ErrorAlert error={enroll.error ?? verify.error} />}
    </section>
  )
}
