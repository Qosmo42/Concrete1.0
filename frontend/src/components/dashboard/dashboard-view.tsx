"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LayoutGrid, PackageCheck, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OrdersPanel } from "@/components/dashboard/orders-panel";
import { ProductsPanel } from "@/components/dashboard/products-panel";
import { useAuth } from "@/context/auth-context";
import { outlineLinkButtonClass } from "@/lib/catalog";
import { isSellerOrAdmin } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

type Tab = "products" | "orders";

const TABS: { id: Tab; label: string; icon: typeof LayoutGrid }[] = [
  { id: "products", label: "Products", icon: LayoutGrid },
  { id: "orders", label: "Orders", icon: PackageCheck },
];

export function DashboardView() {
  const router = useRouter();
  const { user, isLoading, isAuthenticated } = useAuth();
  const [tab, setTab] = useState<Tab>("products");

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent("/dashboard")}`);
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!isSellerOrAdmin(user)) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <Card>
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>Seller access required</CardTitle>
            <CardDescription>
              The dashboard is for seller and admin accounts. You are signed in as{" "}
              <span className="font-medium text-[var(--ink-primary)]">{user.email}</span> (customer).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link href="/orders" className={cn(outlineLinkButtonClass, "h-9 px-4")}>
              View my orders
            </Link>
            <Link href="/products" className={cn(outlineLinkButtonClass, "h-9 px-4")}>
              Browse catalog
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Manage listings, stock levels and order fulfillment.
          </p>
        </div>
        <Badge variant="outline" className="self-start sm:self-auto">
          {user.role === "ADMIN" ? "Admin" : "Seller"} · {user.name}
        </Badge>
      </header>

      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="mb-6 flex gap-1 border-b border-[var(--border-hairline)]"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  const nextTab: Tab = id === "products" ? "orders" : "products";
                  setTab(nextTab);
                  document.getElementById(`tab-${nextTab}`)?.focus();
                }
              }}
              className={cn(
                "-mb-px flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                active
                  ? "border-[var(--accent-primary)] text-[var(--ink-primary)]"
                  : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <section id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "products" ? <ProductsPanel user={user} /> : <OrdersPanel />}
      </section>
    </div>
  );
}
