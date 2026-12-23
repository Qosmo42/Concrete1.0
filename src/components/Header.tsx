import type { ReactNode, RefObject } from 'react'

type HeaderIcon = 'menu' | 'search' | 'bell' | 'chevron'

export function Header({
  page,
  query,
  setQuery,
  searchRef,
  menu,
  setMenu,
  popover,
  setPopover,
  seen,
  setSeen,
  name,
  initials,
  latestTitle,
  navigate,
  iconButton,
  panel,
  secondary,
  renderIcon,
}: {
  page: string
  query: string
  setQuery: (value: string) => void
  searchRef: RefObject<HTMLInputElement | null>
  menu: boolean
  setMenu: (open: boolean) => void
  popover: 'profile' | 'notifications' | null
  setPopover: (value: 'profile' | 'notifications' | null) => void
  seen: boolean
  setSeen: (seen: boolean) => void
  name: string
  initials: string
  latestTitle?: string
  navigate: (next: string) => void
  iconButton: string
  panel: string
  secondary: string
  renderIcon: (name: HeaderIcon, size?: number) => ReactNode
}) {
  return (
    <header className="relative z-10 flex min-h-[69px] flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2 lg:px-7">
      <button
        type="button"
        className={`${iconButton} lg:hidden`}
        aria-label="Open navigation"
        aria-expanded={menu}
        onClick={() => setMenu(true)}
      >
        {renderIcon('menu')}
      </button>
      <p className="mr-auto text-sm font-semibold text-muted">
        Workspace{' '}
        <span className="px-1 text-[#82798f]" aria-hidden="true">
          /
        </span>{' '}
        <span className="text-ink">{page}</span>
      </p>
      <label className="order-last flex min-h-11 w-full items-center gap-2.5 rounded-[9px] border border-line bg-[#fbfaff] px-3 text-muted sm:order-none sm:w-[244px]">
        {renderIcon('search', 17)}
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search content"
          placeholder="Search content…"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted"
        />
        <kbd className="rounded border border-line bg-white px-1.5 text-xs font-medium">⌘ K</kbd>
      </label>
      <button
        type="button"
        className={iconButton}
        aria-label="Notifications"
        aria-expanded={popover === 'notifications'}
        onClick={() => {
          setPopover(popover === 'notifications' ? null : 'notifications')
          setSeen(true)
        }}
      >
        {renderIcon('bell')}
        {!seen && (
          <span className="absolute right-[10px] top-[9px] size-2 rounded-full border border-white bg-accent" />
        )}
      </button>
      <div className="hidden h-8 border-l border-line sm:block" />
      <button
        type="button"
        aria-label="Admin profile"
        aria-expanded={popover === 'profile'}
        className="flex min-h-11 items-center gap-2.5 rounded-lg px-1.5 text-left hover:bg-[#f2edff]"
        onClick={() => setPopover(popover === 'profile' ? null : 'profile')}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eae1ff] text-xs font-bold text-[#593cac]">
          {initials}
        </span>
        <span className="hidden sm:block">
          <b className="block max-w-[132px] truncate text-sm leading-tight">{name}</b>
          <span className="block text-xs text-muted">Administrator</span>
        </span>
        {renderIcon('chevron', 15)}
      </button>
      {popover && (
        <section
          aria-label={popover === 'profile' ? 'Profile options' : 'Notifications'}
          className={`${panel} absolute right-4 top-full mt-2 w-[min(18rem,calc(100%-2rem))] p-4 shadow-lg`}
        >
          {popover === 'profile' ? (
            <>
              <b className="block">{name}</b>
              <p className="mb-3 text-sm text-muted">Administrator · Rayy Academy</p>
              <button type="button" className={secondary} onClick={() => navigate('Settings')}>
                Profile settings
              </button>
            </>
          ) : (
            <>
              <b>Notifications</b>
              <p className="mt-2 text-sm text-muted">
                {latestTitle
                  ? `Latest content update: ${latestTitle}.`
                  : 'No content updates yet.'}
              </p>
            </>
          )}
        </section>
      )}
    </header>
  )
}

