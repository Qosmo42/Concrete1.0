import { Link } from '@heroui/react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { SafeLink } from '@/components/SafeLink'
import { HeroUIRouter } from './router'

function renderAt(path: string, ui: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <HeroUIRouter>{ui}</HeroUIRouter>
    </MemoryRouter>,
  )
}

describe('HeroUIRouter', () => {
  it('leaves external links untouched', () => {
    renderAt('/docs/how-to/go-live', <SafeLink href="https://supabase.com">Supabase</SafeLink>)
    expect(screen.getByRole('link', { name: 'Supabase' })).toHaveAttribute(
      'href',
      'https://supabase.com/',
    )
  })

  it('keeps in-app links as app paths', () => {
    renderAt('/docs/how-to/go-live', <Link href="/profile">Profile</Link>)
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile')
  })
})
