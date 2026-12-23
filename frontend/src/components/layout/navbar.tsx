"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Layers,
  LogOut,
  MessageSquare,
  PackageCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  User as UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { cn } from "@/lib/utils";

const baseLinks = [
  { href: "/products", label: "Catalog", icon: ShoppingBag },
  { href: "/cart", label: "Cart", icon: ShoppingCart },
  { href: "/orders", label: "Orders", icon: PackageCheck },
  { href: "/messages", label: "Messages", icon: MessageSquare },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, isLoading, logout } = useAuth();

  const isSellerOrAdmin = user?.role === "SELLER" || user?.role === "ADMIN";

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--ink-primary)] text-[var(--bg-surface)]">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>ShopAI</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {baseLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
            {isSellerOrAdmin && (
              <Link
                href="/dashboard"
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
                  pathname.startsWith("/dashboard")
                    ? "bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                )}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Dashboard
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {isLoading ? (
            <div className="h-9 w-28 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
          ) : isAuthenticated && user ? (
            <>
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-[var(--ink-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
              >
                <UserIcon
                  className="h-4 w-4 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{user.name}</span>
                <Badge variant={isSellerOrAdmin ? "success" : "secondary"}>
                  {user.role}
                </Badge>
              </Link>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Sign In
                </Button>
              </Link>
              <Link href="/register">
                <Button size="sm">Create Account</Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
