import {
  Breadcrumbs,
  Button,
  Card,
  Drawer,
  IconChevronLeft,
  IconChevronRight,
  Link,
} from '@heroui/react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import {
  buildIndex,
  headingsOf,
  readingOrder,
  SECTIONS,
  type DocHeading,
  type DocPage,
} from './docs-index'
import { DocsMarkdown } from './DocsMarkdown'
import { DocsSidebar, type SidebarState } from './DocsSidebar'

/*
 * In-app viewer for the Markdown files in docs/. They are bundled at build time, so this
 * page works offline and with no backend. Remove it (and the route) when you turn the
 * template into your own app: see docs/how-to/rename-the-app.md.
 */
const PAGES = readingOrder(
  buildIndex(
    import.meta.glob('/docs/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
      string,
      string
    >,
  ),
)

const hrefOf = (p: DocPage) => (p.slug ? `/docs/${p.slug}` : '/docs')
const sectionOf = (id: string) => SECTIONS.find((s) => s.id === id)
const CARD_LINK =
  'flex flex-1 flex-col gap-1 rounded-xl border border-border p-4 no-underline transition-colors hover:border-accent hover:bg-surface'

function useSidebarState(currentSection: string): SidebarState {
  const [query, setQuery] = useState('')
  const [open, setOpenSet] = useState(() => new Set(currentSection ? [currentSection] : []))
  // Opening a page opens its section (adjusting state during render, not in an effect).
  const [seen, setSeen] = useState(currentSection)
  if (currentSection !== seen) {
    setSeen(currentSection)
    if (currentSection && !open.has(currentSection)) {
      setOpenSet(new Set(open).add(currentSection))
    }
  }

  return {
    query,
    setQuery,
    open,
    setOpen: (id, isOpen) =>
      setOpenSet((prev) => {
        const next = new Set(prev)
        if (isOpen) next.add(id)
        else next.delete(id)
        return next
      }),
  }
}

/** The heading nearest the top of the screen. */
function useActiveHeading(headings: DocHeading[]): string | undefined {
  const [active, setActive] = useState<string>()

  useEffect(() => {
    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null)
    if (!elements.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length) setActive(visible[0].target.id)
      },
      { rootMargin: '0px 0px -70% 0px' },
    )
    elements.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [headings])

  return active
}

function OnThisPage({ headings }: { headings: DocHeading[] }) {
  const active = useActiveHeading(headings)
  if (headings.length < 2) return null

  return (
    <nav aria-label="On this page" className="space-y-2 text-sm">
      <p className="font-semibold">On this page</p>
      <ul className="space-y-1 border-l border-border">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              className={
                '-ml-px block border-l py-0.5 leading-snug no-underline transition-colors ' +
                (h.level === 3 ? 'pl-6 ' : 'pl-3 ') +
                (h.id === active
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted hover:text-foreground')
              }
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function PrevNext({ page }: { page: DocPage }) {
  const index = PAGES.indexOf(page)
  const prev = PAGES[index - 1]
  const next = PAGES[index + 1]
  const card = (p: DocPage, dir: 'prev' | 'next') => (
    <Link
      href={hrefOf(p)}
      className={CARD_LINK + (dir === 'next' ? ' items-end text-right' : ' items-start text-left')}
    >
      <span className="flex items-center gap-1 text-xs text-muted">
        {dir === 'prev' && <IconChevronLeft className="size-3" />}
        {dir === 'prev' ? 'Previous' : 'Next'}
        {dir === 'next' && <IconChevronRight className="size-3" />}
      </span>
      <span className="font-medium text-foreground">{p.title}</span>
    </Link>
  )

  return (
    <nav
      aria-label="Previous and next page"
      className="flex flex-col gap-3 border-t border-border pt-8 sm:flex-row"
    >
      {prev ? card(prev, 'prev') : <span className="hidden flex-1 sm:block" />}
      {next ? card(next, 'next') : <span className="hidden flex-1 sm:block" />}
    </nav>
  )
}

function Crumbs({ sectionId, title }: { sectionId: string; title?: string }) {
  const section = sectionOf(sectionId)
  return (
    <Breadcrumbs>
      <Breadcrumbs.Item href="/docs">Docs</Breadcrumbs.Item>
      {section && (
        <Breadcrumbs.Item href={title ? `/docs/${section.id}` : undefined}>
          {section.title}
        </Breadcrumbs.Item>
      )}
      {title && <Breadcrumbs.Item>{title}</Breadcrumbs.Item>}
    </Breadcrumbs>
  )
}

function SectionList({ sectionId }: { sectionId: string }) {
  const section = sectionOf(sectionId)!
  const pages = PAGES.filter((p) => p.section === sectionId)

  return (
    <div className="space-y-6">
      <Crumbs sectionId={sectionId} />
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{section.title}</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pages.map((p) => (
          <li key={p.slug} className="flex">
            <Link href={hrefOf(p)} className={`${CARD_LINK} items-start text-left`}>
              <span className="font-medium text-foreground">{p.title}</span>
              {p.summary && <span className="line-clamp-2 text-sm text-muted">{p.summary}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Article({ page }: { page: DocPage }) {
  const isSectionIndex = page.slug === page.section
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        {page.slug && (
          <Crumbs sectionId={page.section} title={isSectionIndex ? undefined : page.title} />
        )}
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{page.title}</h1>
      </header>
      <DocsMarkdown page={page} />
      <PrevNext page={page} />
    </div>
  )
}

export function DocsPage() {
  const slug = (useParams()['*'] ?? '').replace(/\/+$/, '')
  const { hash } = useLocation()
  const page = PAGES.find((p) => p.slug === slug)
  const isSection = !page && SECTIONS.some((s) => s.id === slug)
  const sidebar = useSidebarState(page?.section ?? (isSection ? slug : ''))
  const headings = useMemo(() => (page ? headingsOf(page.markdown) : []), [page])

  // The mobile menu closes when a page is picked.
  const [menuOpen, setMenuOpen] = useState(false)
  const [shownSlug, setShownSlug] = useState(slug)
  if (slug !== shownSlug) {
    setShownSlug(slug)
    setMenuOpen(false)
  }

  // Jump to the linked heading, or to the top when opening a new page.
  useEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [slug, hash])

  const nav = <DocsSidebar pages={PAGES} current={slug} state={sidebar} />

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_12rem]">
      <aside className="hidden lg:block">
        <div className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto pr-2 pb-6">{nav}</div>
      </aside>

      <article className="min-w-0 space-y-6">
        <div className="lg:hidden">
          <Drawer isOpen={menuOpen} onOpenChange={setMenuOpen}>
            <Button variant="secondary" size="sm">
              Browse the docs
            </Button>
            <Drawer.Backdrop>
              <Drawer.Content placement="left">
                <Drawer.Dialog aria-label="Documentation">
                  <Drawer.CloseTrigger />
                  <Drawer.Header>
                    <Drawer.Heading>Documentation</Drawer.Heading>
                  </Drawer.Header>
                  <Drawer.Body>{nav}</Drawer.Body>
                </Drawer.Dialog>
              </Drawer.Content>
            </Drawer.Backdrop>
          </Drawer>
        </div>

        <div className="mx-auto max-w-3xl">
          {page ? (
            <Article page={page} />
          ) : isSection ? (
            <SectionList sectionId={slug} />
          ) : (
            <Card>
              <Card.Header>
                <Card.Title>Page not found</Card.Title>
                <Card.Description>
                  There is no doc at this address. <Link href="/docs">Back to the docs</Link>
                </Card.Description>
              </Card.Header>
            </Card>
          )}
        </div>
      </article>

      <aside className="hidden xl:block">
        <div className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto">
          <OnThisPage headings={headings} />
        </div>
      </aside>
    </div>
  )
}
