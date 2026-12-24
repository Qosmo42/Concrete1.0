import { RouterProvider } from '@heroui/react'
import type { ReactNode } from 'react'
import { useHref, useNavigate, type NavigateOptions } from 'react-router-dom'

declare module 'react-aria-components' {
  interface RouterConfig {
    routerOptions: NavigateOptions
  }
}

/**
 * React Router resolves every href against the current page, which would turn
 * "https://example.com" into "/current/page/https:/example.com". Leave absolute URLs alone.
 */
function useRouterHref(href: string): string {
  const resolved = useHref(href)
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//') ? href : resolved
}

/** Lets HeroUI <Link href> and <Button href> navigate client-side with React Router. */
export function HeroUIRouter({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  return (
    <RouterProvider navigate={navigate} useHref={useRouterHref}>
      {children}
    </RouterProvider>
  )
}
