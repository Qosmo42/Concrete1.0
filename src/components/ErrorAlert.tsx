import { Alert } from '@heroui/react'
import { friendlyError } from '@/lib/errors'

export function ErrorAlert({ error }: { error: unknown }) {
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Something went wrong</Alert.Title>
        <Alert.Description>{friendlyError(error)}</Alert.Description>
      </Alert.Content>
    </Alert>
  )
}
