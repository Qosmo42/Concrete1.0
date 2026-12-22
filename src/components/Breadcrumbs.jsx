import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useStore } from '../store/StoreContext'
import { getBreadcrumbs } from '../utils/routes'

const linkCls = 'block truncate rounded px-1 py-0.5 transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
const menuLinkCls = 'flex min-h-[40px] items-center rounded-lg px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-[#f6f8fd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

export default function Breadcrumbs() {
  const { state } = useStore()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)
  const buttonRef = useRef(null)

  const crumbs = getBreadcrumbs(pathname, state)
  const root = crumbs[0]
  const last = crumbs[crumbs.length - 1]
  const middle = crumbs.slice(1, -1)
  const title = crumbs.map((crumb) => crumb.label).reverse().join(' · ')

  useEffect(() => {
    document.title = title
  }, [title])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      buttonRef.current?.focus()
    }
    const onPopState = () => setMenuOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('popstate', onPopState)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('popstate', onPopState)
    }
  }, [menuOpen])

  const separator = <span aria-hidden="true" className="shrink-0 text-[#94a3b8]">›</span>

  return (
    <nav aria-label="Migas de pan" className="min-w-0 text-[11px] text-muted lg:text-xs">
      <ol className="flex min-w-0 items-center gap-1.5">
        <li className="flex min-w-0 items-center gap-1.5">
          {root.current ? (
            <strong className="min-w-0 truncate font-bold text-ink" aria-current="page" title={root.label}>{root.label}</strong>
          ) : (
            <Link to="/" className={`${linkCls} max-w-[6.5rem] font-semibold`} title={root.label}>{root.label}</Link>
          )}
        </li>

        {middle.map((crumb) => (
          <li key={crumb.to || crumb.label} className="hidden min-w-0 items-center gap-1.5 lg:flex">
            {separator}
            <Link to={crumb.to} className={`${linkCls} max-w-[10rem] xl:max-w-[13rem]`} title={crumb.label}>{crumb.label}</Link>
          </li>
        ))}

        {middle.length > 0 && (
          <li
            ref={menuRef}
            className="relative flex shrink-0 items-center gap-1.5 lg:hidden"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false)
            }}
          >
            {separator}
            <button
              ref={buttonRef}
              type="button"
              className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center rounded-lg border border-line bg-white text-sm font-bold text-muted transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Mostrar niveles intermedios"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls="breadcrumb-menu"
            >
              <span aria-hidden="true">…</span>
            </button>
            {menuOpen && (
              <div id="breadcrumb-menu" role="menu" aria-label="Niveles intermedios" className="absolute top-full left-0 z-50 mt-2 min-w-[190px] rounded-xl border border-line bg-white p-1.5 shadow-card">
                {middle.map((crumb) => (
                  <Link
                    key={crumb.to || crumb.label}
                    to={crumb.to}
                    role="menuitem"
                    className={menuLinkCls}
                    onClick={() => setMenuOpen(false)}
                  >
                    {crumb.label}
                  </Link>
                ))}
              </div>
            )}
          </li>
        )}

        {last !== root && (
          <li className="flex min-w-0 items-center gap-1.5">
            {separator}
            <strong className="min-w-0 truncate font-bold text-ink" aria-current="page" title={last.label}>{last.label}</strong>
          </li>
        )}
      </ol>
    </nav>
  )
}
