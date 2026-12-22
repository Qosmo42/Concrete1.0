"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuthSession } from "@/app/_hooks/use-membership";
import { isProTier } from "@/lib/membership";
import { BrandMarkIcon, CloseIcon, CrownIcon, MenuIcon } from "./icons";

const NAV_ITEMS = [
  { href: "/", label: "Beranda" },
  { href: "/konten", label: "Konten" },
  { href: "/forum", label: "Forum" },
  { href: "/langganan", label: "Langganan" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const session = useAuthSession();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (href: string): boolean => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-foreground transition-opacity hover:opacity-85"
        >
          <BrandMarkIcon className="text-primary" />
          <span className="text-base font-semibold tracking-tight">
            LingkarKarya
          </span>
        </Link>

        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-1 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-secondary text-secondary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {session.tier === "guest" ? (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Masuk
              </Link>
              <Link
                href="/langganan"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <CrownIcon width={15} height={15} />
                Gabung Pro
              </Link>
            </>
          ) : (
            <Link
              href="/member"
              className="flex items-center gap-2.5 rounded-full border border-border bg-card py-1 pl-1 pr-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/50"
            >
              <Image
                src={session.avatar}
                alt={session.name}
                width={28}
                height={28}
                className="h-7 w-7 rounded-full object-cover"
              />
              <span className="max-w-[120px] truncate">{session.name}</span>
              {isProTier(session.tier) && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-pro-surface px-1.5 py-0.5 text-[10px] font-semibold text-pro">
                  PRO
                </span>
              )}
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:bg-muted md:hidden"
        >
          {menuOpen ? <CloseIcon /> : <MenuIcon />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-border bg-card px-4 py-4 md:hidden">
          <nav aria-label="Navigasi mobile" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? "bg-secondary text-secondary-foreground"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
              {session.tier === "guest" ? (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg border border-border px-3 py-2.5 text-center text-sm font-medium text-foreground"
                  >
                    Masuk / Akun Demo
                  </Link>
                  <Link
                    href="/langganan"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg bg-primary px-3 py-2.5 text-center text-sm font-semibold text-primary-foreground"
                  >
                    Gabung Membership Pro
                  </Link>
                </>
              ) : (
                <Link
                  href="/member"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm font-medium text-foreground"
                >
                  <Image
                    src={session.avatar}
                    alt={session.name}
                    width={28}
                    height={28}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                  <span>Dashboard {session.name}</span>
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
