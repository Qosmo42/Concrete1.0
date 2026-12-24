import { Button } from '@heroui/react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { ConnectionStatus } from './ConnectionStatus'
import { WelcomeContent } from './WelcomeContent'

export function HomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  return (
    <WelcomeContent
      status={<ConnectionStatus />}
      actions={
        <>
          {user ? (
            <Button onPress={() => navigate('/profile')}>Your profile</Button>
          ) : (
            <Button onPress={() => navigate('/sign-in')}>Sign in</Button>
          )}
          <Button variant="secondary" onPress={() => navigate('/docs')}>
            Read the docs
          </Button>
        </>
      }
    />
  )
}
