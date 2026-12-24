import { Link } from '@heroui/react'
import type { ReactNode } from 'react'
import { safeUrl } from '@/lib/safe-url'

/**
 * Use this for ANY link whose URL comes from users or the database. Unsafe URLs
 * (javascript:, data:, ...) render as plain text instead of a clickable link.
 */
export function SafeLink({ href, children }: { href: unknown; children: ReactNode }) {
  const url = safeUrl(href, { allowMailto: true })
  if (!url) return <span>{children}</span>
  const external = !url.startsWith('/')
  return (
    <Link
      href={url}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer nofollow' : undefined}
    >
      {children}
    </Link>
  )
}
