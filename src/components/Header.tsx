import { useEffect, useState } from "react";
import { assets, navItems, site, type NavEntry } from "../data/site";
import { Icon, SocialIcon, StarRow } from "./Icons";

type PageKind = "home" | "about" | "contact" | "products" | "catalog";

function NavItem({ item, active }: { item: NavEntry; active: boolean }) {
  const [open, setOpen] = useState(false);
  const hasGroups = Boolean(item.groups?.length);
  const hasMenu = hasGroups || Boolean(item.children?.length);

  const closeMenu = () => {
    setOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  return (
    <li
      className="group relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <a
        href={item.href}
        onClick={closeMenu}
        className={`flex items-center gap-1 px-2 py-2 text-[13px] font-bold uppercase tracking-[0.5px] transition-colors hover:text-gold-hover ${
          active ? "text-gold-hover" : "text-navy"
        }`}
      >
        {item.label}
        {hasMenu && <Icon name="chevronDown" className="h-3.5 w-3.5" />}
      </a>

      {hasMenu && (
        <div
          className={`absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3 transition duration-200 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 ${
            open ? "visible translate-y-0 opacity-100" : "invisible translate-y-1 opacity-0"
          }`}
        >
          <div
            className={`overflow-hidden rounded-xl border border-slate-100 bg-white shadow-2xl ${
              hasGroups ? "w-[720px]" : "w-[440px]"
            }`}
          >
            {hasGroups ? (
              <>
                <div className="grid grid-cols-3 gap-5 p-5">
                  {item.groups?.map((group) => (
                    <div key={group.title}>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-gold-hover">
                        {group.title}
                      </p>
                      <ul className="mt-3 grid gap-1">
                        {group.links.map((link) => (
                          <li key={link.label}>
                            <a
                              href={link.href}
                              onClick={closeMenu}
                              className="group/link flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-mist"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-mist text-navy transition-colors group-hover/link:bg-navy group-hover/link:text-gold">
                                <Icon name={link.icon ?? "grid"} className="h-4 w-4" />
                              </span>
                              <span className="text-[13px] font-semibold text-navy">{link.label}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-4">
                <ul className="grid grid-cols-2 gap-2">
                  {item.children?.map((child) => (
                    <li key={child.label}>
                      <a
                        href={child.href}
                        onClick={closeMenu}
                        className="group/link flex h-full items-start gap-2.5 rounded-lg border border-slate-100 p-3 transition-colors hover:border-gold hover:bg-mist/60"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-mist text-navy transition-colors group-hover/link:bg-navy group-hover/link:text-gold">
                          <Icon name={child.icon ?? "mapPin"} className="h-4 w-4" />
                        </span>
                        <span>
                          <span className="block text-[13px] font-bold text-navy">{child.label}</span>
                          {child.description && (
                            <span className="mt-0.5 block text-[11px] leading-4 text-ink">
                              {child.description}
                            </span>
                          )}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                <a
                  href={item.href}
                  className="mt-3 inline-flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wide text-link hover:text-navy"
                >
                  View coverage
                  <Icon name="arrowRight" className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function MobileNavItem({
  item,
  active,
  onNavigate,
}: {
  item: NavEntry;
  active: boolean;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const hasMenu = Boolean(item.groups?.length || item.children?.length);

  if (!hasMenu) {
    return (
      <li className="border-b border-slate-100">
        <a
          href={item.href}
          onClick={onNavigate}
          className={`flex py-3 text-sm font-bold uppercase tracking-wide ${
            active ? "text-gold-hover" : "text-navy"
          }`}
        >
          {item.label}
        </a>
      </li>
    );
  }

  return (
    <li className="border-b border-slate-100">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-3 text-left text-sm font-bold uppercase tracking-wide text-navy"
      >
        <span className={active ? "text-gold-hover" : undefined}>{item.label}</span>
        <Icon
          name="chevronDown"
          className={`h-4 w-4 text-gold-hover transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="pb-4">
          {item.groups
            ? item.groups.map((group) => (
                <div key={group.title} className="mt-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-hover">
                    {group.title}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {group.links.map((link) => (
                      <a
                        key={link.label}
                        href={link.href}
                        onClick={onNavigate}
                        className="flex min-h-10 items-center gap-2 rounded-md border border-slate-100 bg-mist/50 px-2 py-2 text-[11px] font-semibold leading-4 text-navy"
                      >
                        <Icon name={link.icon ?? "grid"} className="h-3.5 w-3.5 shrink-0 text-gold-hover" />
                        <span>{link.label}</span>
                      </a>
                    ))}
                  </div>
                </div>
              ))
            : (
                <div className="grid grid-cols-2 gap-2">
                  {item.children?.map((child) => (
                    <a
                      key={child.label}
                      href={child.href}
                      onClick={onNavigate}
                      className="flex items-start gap-2 rounded-md border border-slate-100 bg-mist/50 p-2.5"
                    >
                      <Icon name={child.icon ?? "mapPin"} className="mt-0.5 h-4 w-4 shrink-0 text-gold-hover" />
                      <span>
                        <span className="block text-xs font-bold text-navy">{child.label}</span>
                        {child.description && (
                          <span className="mt-0.5 block text-[10px] leading-4 text-ink">
                            {child.description}
                          </span>
                        )}
                      </span>
                    </a>
                  ))}
                </div>
              )}
          <a
            href={item.href}
            onClick={onNavigate}
            className="mt-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-link"
          >
            View all {item.label.toLowerCase()}
            <Icon name="arrowRight" className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </li>
  );
}

export function Header({ currentPage = "home" }: { currentPage?: PageKind }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setMenuOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  const isActive = (item: NavEntry) => {
    if (currentPage === "about") return item.label === "ABOUT";
    if (currentPage === "contact") return item.label === "CONTACT";
    if (currentPage === "products" || currentPage === "catalog") return item.label === "PRODUCTS";
    return item.label === "HOME";
  };

  return (
    <header className="sticky top-0 z-50 w-full">
      <div className="bg-navy text-white">
        <div className="site-container flex min-h-[55px] items-center justify-between gap-6 py-2">
          <div className="hidden items-center gap-3 lg:flex">
            <StarRow className="h-4 w-4 text-gold" />
            <span className="text-xs font-semibold uppercase tracking-wide text-white/90">
              4.7 / 5 from 2,000+ reviews
            </span>
          </div>

          <div className="flex w-full items-center justify-between gap-4 lg:w-auto lg:justify-end lg:gap-10">
            <a href={site.phoneHref} className="flex items-center gap-2 text-gold transition-colors hover:text-white">
              <Icon name="phone" className="h-5 w-5" />
              <span className="text-[13px] font-bold leading-tight sm:text-base">{site.phoneLabel}</span>
            </a>
            <a
              href={site.mapUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 text-gold transition-colors hover:text-white"
              aria-label="View our location on Google Maps"
            >
              <Icon name="mapPin" className="h-5 w-5" />
              <span className="text-[13px] font-bold leading-tight sm:text-base">Dubai, UAE</span>
            </a>
            <a
              href={site.twitterUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Follow HULM ALMUGHTARIB on X"
              className="hidden items-center gap-2 text-gold transition-colors hover:text-white lg:flex"
            >
              <SocialIcon name="x" className="text-base" />
              <span className="text-[13px] font-bold leading-tight sm:text-base">Follow on X</span>
            </a>
            <div className="hidden items-center gap-2 text-gold sm:flex">
              <Icon name="clock" className="h-5 w-5" />
              <span className="text-[13px] font-bold leading-tight sm:text-base">24/7 OPEN</span>
            </div>
          </div>
        </div>
      </div>

      <div className="border border-navy bg-white">
        <div className="site-container flex min-h-[78px] items-center justify-between gap-4 px-3 lg:px-0">
          <a href="/" className="flex shrink-0 items-center gap-3" aria-label="Hulm Almughtarib Technical Services Co home">
            <span className="flex items-center justify-center rounded-md bg-navy p-1.5">
              <img
                src={assets.hulmMark}
                alt="Hulm Almughtarib Technical Services Co"
                className="h-11 w-auto object-contain"
              />
            </span>
            <span className="text-left leading-tight">
              <span className="block text-[9px] font-extrabold uppercase tracking-wide text-navy sm:text-[11px]">
                HULM ALMUGHTARIB
              </span>
              <span className="block text-[8px] font-semibold uppercase tracking-wide text-navy/80 sm:text-[10px]">
                TECHNICAL SERVICES CO
              </span>
            </span>
          </a>

          <nav className="hidden flex-1 items-center justify-center lg:flex" aria-label="Primary menu">
            <ul className="flex items-center">
              {navItems.map((item) => (
                <NavItem key={item.label} item={item} active={isActive(item)} />
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-3">
            <a href={site.bookingUrl} className="btn-gold hidden md:inline-flex">
              <Icon name="calendar" className="h-4 w-4" />
              BOOKING NOW
            </a>

            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded bg-navy text-white lg:hidden"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name={menuOpen ? "close" : "menu"} className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute right-0 top-0 h-full w-[min(88vw,360px)] overflow-y-auto bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <span className="flex items-center gap-3">
                <span className="flex h-14 w-14 items-center justify-center rounded-md bg-navy p-1.5">
                  <img src={assets.hulmMark} alt="Hulm Almughtarib" className="h-full w-full object-contain" />
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-[11px] font-extrabold uppercase tracking-wide text-navy">
                    HULM ALMUGHTARIB
                  </span>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-navy/80">
                    TECHNICAL SERVICES CO
                  </span>
                </span>
              </span>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded bg-navy text-white"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <ul className="p-4">
              {navItems.map((item) => (
                <MobileNavItem
                  key={item.label}
                  item={item}
                  active={isActive(item)}
                  onNavigate={() => setMenuOpen(false)}
                />
              ))}
            </ul>
            <div className="p-4">
              <a href={site.bookingUrl} className="btn-gold w-full">
                <Icon name="calendar" className="h-4 w-4" />
                BOOKING NOW
              </a>
              <a
                href={site.twitterUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-navy"
              >
                <SocialIcon name="x" className="text-base" />
                Follow us on X
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
