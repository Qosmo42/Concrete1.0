import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { isNavGroup, NAV_ENTRIES } from '@/constants/navigation'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import BrandLogo from './BrandLogo'

const topLinkClass =
  'relative p-0 text-[15px] font-medium text-ink/80 hover:bg-transparent hover:text-brand-700 focus:bg-transparent'
const activeClass =
  'text-ink after:absolute after:-bottom-[24px] after:left-0 after:h-0.5 after:w-full after:bg-brand-600'

function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false)
  // Controlled so the dropdown can be closed after a link inside it is clicked
  const [menuValue, setMenuValue] = useState<unknown>(null)
  const closeMenu = () => setMenuValue(null)
  const { pathname } = useLocation()
  const isHome = pathname === ROUTES.HOME

  return (
    <header className="sticky top-0 z-50 border-b border-black/5 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:h-[72px] lg:px-10">
        <BrandLogo />

        <NavigationMenu className="hidden lg:flex" value={menuValue} onValueChange={setMenuValue}>
          <NavigationMenuList className="gap-9">
            <NavigationMenuItem>
              <NavigationMenuLink render={<Link to={ROUTES.HOME} />} className={cn(topLinkClass, isHome && activeClass)}>
                Trang chủ
              </NavigationMenuLink>
            </NavigationMenuItem>

            {NAV_ENTRIES.map((entry) =>
              isNavGroup(entry) ? (
                <NavigationMenuItem key={entry.label}>
                  <NavigationMenuTrigger
                    className={cn(
                      'h-auto bg-transparent px-0 py-0 text-[15px] text-ink/80 hover:bg-transparent hover:text-brand-700 focus:bg-transparent data-open:bg-transparent data-popup-open:bg-transparent',
                      entry.activePrefix && pathname.startsWith(entry.activePrefix) && activeClass,
                    )}
                  >
                    {entry.label}
                  </NavigationMenuTrigger>
                  <NavigationMenuContent>
                    <ul className="w-64 p-1">
                      {entry.children.map((child) => (
                        <li key={child.label}>
                          <NavigationMenuLink
                            render={<Link to={child.href} />}
                            onClick={closeMenu}
                            className="flex-col items-start gap-0.5 px-3 py-2 hover:bg-brand-50"
                          >
                            <span className="font-medium text-ink">{child.label}</span>
                            {child.description && <span className="text-xs text-ink/60">{child.description}</span>}
                          </NavigationMenuLink>
                        </li>
                      ))}
                    </ul>
                  </NavigationMenuContent>
                </NavigationMenuItem>
              ) : (
                <NavigationMenuItem key={entry.label}>
                  <NavigationMenuLink render={<Link to={entry.href} />} className={topLinkClass}>
                    {entry.label}
                  </NavigationMenuLink>
                </NavigationMenuItem>
              ),
            )}
          </NavigationMenuList>
        </NavigationMenu>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger
            render={<Button variant="outline" size="icon-lg" className="lg:hidden" aria-label="Mở menu" />}
          >
            <Menu className="size-5" />
          </SheetTrigger>
          <SheetContent side="right" className="w-72">
            <SheetHeader>
              <SheetTitle>
                <BrandLogo />
              </SheetTitle>
            </SheetHeader>
            <nav className="flex flex-col gap-1 overflow-y-auto px-4 pb-6" onClick={() => setMobileOpen(false)}>
              <Link
                to={ROUTES.HOME}
                className={cn('rounded-lg px-3 py-2.5 hover:bg-brand-50', isHome && 'font-medium text-brand-700')}
              >
                Trang chủ
              </Link>
              {NAV_ENTRIES.map((entry) =>
                isNavGroup(entry) ? (
                  <div key={entry.label} className="py-1">
                    <p className="px-3 pt-1.5 pb-1 text-xs font-semibold tracking-wide text-ink/50 uppercase">
                      {entry.label}
                    </p>
                    {entry.children.map((child) => (
                      <Link
                        key={child.label}
                        to={child.href}
                        className={cn(
                          'block rounded-lg py-2 pr-3 pl-6 hover:bg-brand-50',
                          pathname === child.href && 'font-medium text-brand-700',
                        )}
                      >
                        {child.label}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Link key={entry.label} to={entry.href} className="rounded-lg px-3 py-2.5 hover:bg-brand-50">
                    {entry.label}
                  </Link>
                ),
              )}
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  )
}

export default SiteHeader
