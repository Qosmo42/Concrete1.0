import { Button, Link, Separator, Spinner } from '@heroui/react'
import { Suspense } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { NavItem } from './NavItem'

export function Layout() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const width = useMatch('/docs/*') ? 'max-w-7xl' : 'max-w-5xl'

  async function handleSignOut() {
    await signOut()
    navigate('/', { replace: true })
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header>
        <nav className={`mx-auto flex ${width} flex-wrap items-center gap-4 p-4`} aria-label="Main">
          <Link href="/" className="mr-auto text-lg font-bold no-underline">
            App
          </Link>
          <NavItem href="/">Home</NavItem>
          <NavItem href="/docs">Docs</NavItem>
          {user ? (
            <>
              <NavItem href="/profile">Profile</NavItem>
              {profile?.role === 'admin' && <NavItem href="/admin/users">Users</NavItem>}
              <Button size="sm" variant="secondary" onPress={handleSignOut}>
                Sign out
              </Button>
            </>
          ) : (
            <NavItem href="/sign-in">Sign in</NavItem>
          )}
        </nav>
        <Separator />
      </header>
      <main className={`mx-auto w-full ${width} flex-1 p-4`}>
        <Suspense
          fallback={
            <div className="flex justify-center p-10">
              <Spinner aria-label="Loading page" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
