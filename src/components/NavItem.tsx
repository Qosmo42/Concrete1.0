import { Link } from '@heroui/react'
import { useLocation } from 'react-router-dom'

/** Header navigation link that marks itself as the current page. */
export function NavItem({ href, children }: { href: string; children: string }) {
  const { pathname } = useLocation()
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={active ? 'font-semibold underline underline-offset-4' : 'no-underline'}
    >
      {children}
    </Link>
  )
}
