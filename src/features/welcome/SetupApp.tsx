import { Link, Separator, Spinner } from '@heroui/react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useMatch } from 'react-router-dom'
import { NavItem } from '@/components/NavItem'
import type { EnvCheck } from '@/lib/env-check'
import { HeroUIRouter } from '@/router'
import { SetupScreen } from './SetupScreen'

const DocsPage = lazy(() =>
  import('@/features/docs/DocsPage').then((m) => ({ default: m.DocsPage })),
)

type Problem = Extract<EnvCheck, { ok: false }>

function SetupLayout() {
  const width = useMatch('/docs/*') ? 'max-w-7xl' : 'max-w-5xl'
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header>
        <nav className={`mx-auto flex ${width} flex-wrap items-center gap-4 p-4`} aria-label="Main">
          <Link href="/" className="mr-auto text-lg font-bold no-underline">
            App
          </Link>
          <NavItem href="/">Home</NavItem>
          <NavItem href="/docs">Docs</NavItem>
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

/**
 * What runs when no (or an unsafe) backend is configured: the welcome/setup screen and the
 * docs. Nothing here imports the Supabase client, so nothing tries to connect anywhere.
 */
export function SetupApp({ problem }: { problem: Problem }) {
  return (
    <BrowserRouter>
      <HeroUIRouter>
        <Routes>
          <Route element={<SetupLayout />}>
            <Route index element={<SetupScreen problem={problem} />} />
            <Route path="docs/*" element={<DocsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HeroUIRouter>
    </BrowserRouter>
  )
}
