import { Disclosure, Link, SearchField } from '@heroui/react'
import { SECTIONS, searchPages, type DocPage } from './docs-index'

function PageLink({ page, current }: { page: DocPage; current: string }) {
  const active = page.slug === current
  return (
    <li>
      <Link
        href={page.slug ? `/docs/${page.slug}` : '/docs'}
        aria-current={active ? 'page' : undefined}
        className={
          'block rounded-md px-3 py-1.5 text-sm leading-snug no-underline transition-colors ' +
          (active
            ? 'bg-accent-soft font-medium text-accent-soft-foreground'
            : 'text-muted hover:bg-surface-secondary hover:text-foreground')
        }
      >
        {page.title}
      </Link>
    </li>
  )
}

export interface SidebarState {
  query: string
  setQuery: (query: string) => void
  /** Section ids that are open. */
  open: Set<string>
  setOpen: (id: string, isOpen: boolean) => void
}

export function DocsSidebar({
  pages,
  current,
  state,
}: {
  pages: DocPage[]
  current: string
  state: SidebarState
}) {
  const { query, setQuery, open, setOpen } = state
  const results = query.trim() ? searchPages(pages, query) : null

  return (
    <nav aria-label="Documentation" className="space-y-4">
      <SearchField aria-label="Search the docs" value={query} onChange={setQuery}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="Search the docs" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>

      {results ? (
        results.length ? (
          <ul className="space-y-0.5" aria-label="Search results">
            {results.map((p) => (
              <PageLink key={p.slug} page={p} current={current} />
            ))}
          </ul>
        ) : (
          <p className="px-3 text-sm text-muted">No pages match “{query.trim()}”.</p>
        )
      ) : (
        <div className="space-y-1">
          <ul>
            {pages
              .filter((p) => p.section === '')
              .map((p) => (
                <PageLink key={p.slug} page={p} current={current} />
              ))}
          </ul>
          {SECTIONS.map((s) => {
            const sectionPages = pages.filter((p) => p.section === s.id)
            return (
              <Disclosure
                key={s.id}
                isExpanded={open.has(s.id)}
                onExpandedChange={(isOpen) => setOpen(s.id, isOpen)}
              >
                <Disclosure.Heading>
                  <Disclosure.Trigger className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-semibold text-foreground hover:bg-surface-secondary">
                    <span>
                      {s.title}
                      <span className="ml-2 text-xs font-normal text-muted">
                        {sectionPages.length}
                      </span>
                    </span>
                    <Disclosure.Indicator />
                  </Disclosure.Trigger>
                </Disclosure.Heading>
                <Disclosure.Content>
                  <Disclosure.Body className="p-0">
                    <ul className="ml-3 space-y-0.5 border-l border-border pb-2 pl-2">
                      {sectionPages.map((p) => (
                        <PageLink key={p.slug} page={p} current={current} />
                      ))}
                    </ul>
                  </Disclosure.Body>
                </Disclosure.Content>
              </Disclosure>
            )
          })}
        </div>
      )}
    </nav>
  )
}
