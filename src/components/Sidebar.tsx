import type { ReactNode } from 'react'
import rayyLogo from '../assets/rayy-logo.png'

export interface NavGroup<TIcon extends string> {
  title: string
  items: { label: string; icon: TIcon }[]
}

export function Sidebar<TIcon extends string>({
  page,
  nav,
  menu,
  setMenu,
  navigate,
  renderIcon,
}: {
  page: string
  nav: NavGroup<TIcon>[]
  menu: boolean
  setMenu: (open: boolean) => void
  navigate: (next: string) => void
  renderIcon: (name: TIcon | 'close', size?: number) => ReactNode
}) {
  return (
    <>
      <aside
        className={`${
          menu ? 'flex' : 'hidden'
        } fixed inset-y-0 left-0 z-30 w-60 flex-col bg-sidebar px-4 text-white lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen`}
      >
        <div className="flex h-[82px] items-center gap-3 px-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-white p-1">
            <img
              src={rayyLogo}
              alt="Rayy Academy logo"
              className="h-full w-full object-contain"
              draggable={false}
            />
          </span>
          <div className="min-w-0">
            <div className="whitespace-nowrap text-[17px] font-bold leading-tight tracking-[-.025em]">
              Rayy Academy
            </div>
            <div className="mt-0.5 text-xs font-medium text-[#d6cdeb]">Content Management</div>
          </div>
          <button
            type="button"
            className="absolute right-1 top-1 grid size-11 place-items-center rounded text-white lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          >
            {renderIcon('close', 16)}
          </button>
        </div>
        <nav aria-label="Workspace navigation" className="mt-4 space-y-7 overflow-y-auto">
          {nav.map((group) => (
            <div key={group.title}>
              <div className="mb-2 px-3 text-xs font-bold tracking-[.13em] text-[#d1c6ea] uppercase">
                {group.title}
              </div>
              <div className="grid gap-1">
                {group.items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => navigate(item.label)}
                    aria-current={page === item.label ? 'page' : undefined}
                    className={`relative flex min-h-11 w-full items-center gap-3 rounded-[8px] px-3 text-left text-sm font-semibold ${
                      page === item.label
                        ? 'bg-[#493976] text-white before:absolute before:inset-y-[11px] before:left-0 before:w-[3px] before:rounded-full before:bg-[#bb9eff]'
                        : 'text-[#e4dcf3] hover:bg-white/10'
                    }`}
                  >
                    {renderIcon(item.icon, 18)}
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-auto pb-5 pt-4">
          <div className="flex items-center gap-3 rounded-[10px] border border-[#584974] bg-[#322956] px-3 py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white p-0.5">
              <img
                src={rayyLogo}
                alt=""
                className="h-full w-full object-contain"
                draggable={false}
              />
            </span>
            <div>
              <div className="text-sm font-semibold">Academy Workspace</div>
              <div className="text-xs text-[#d6cdeb]">CMS Preview</div>
            </div>
          </div>
        </div>
      </aside>
      {menu && (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-sidebar/50 lg:hidden"
          aria-label="Dismiss navigation"
          onClick={() => setMenu(false)}
        />
      )}
    </>
  )
}

