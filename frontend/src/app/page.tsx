import Link from "next/link";
import {
  ArrowUpRight,
  MessageSquare,
  PackageCheck,
  Scale,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const modules = [
  {
    title: "Authentication & Profile",
    href: "/profile",
    owner: "Habibur Rahman",
    phase: "Phase 1 — Live",
    status: "success" as const,
    icon: ShieldCheck,
    description:
      "JWT access + refresh rotation, role-based accounts (CUSTOMER & SELLER), and profile editing.",
  },
  {
    title: "Product Catalog & Details",
    href: "/products",
    owner: "Faiyaz",
    phase: "Phase 2 — Shell",
    status: "secondary" as const,
    icon: ShoppingBag,
    description:
      "Searchable, filterable catalog with category, price & rating filters and fast skeleton loading.",
  },
  {
    title: "Cart, Checkout & Orders",
    href: "/cart",
    owner: "Jabir",
    phase: "Phase 2 — Shell",
    status: "secondary" as const,
    icon: ShoppingCart,
    description:
      "Persistent cart, shipping + sandbox payment checkout, and 4-stage order tracking timeline.",
  },
  {
    title: "Seller Dashboard",
    href: "/dashboard",
    owner: "Rishi",
    phase: "Phase 3 — Shell",
    status: "secondary" as const,
    icon: SlidersHorizontal,
    description:
      "Product CRUD, inventory stock updates, and live order fulfillment status progression.",
  },
  {
    title: "Real-Time Messaging",
    href: "/messages",
    owner: "Rishi + Habibur",
    phase: "Phase 3 — Shell",
    status: "secondary" as const,
    icon: MessageSquare,
    description:
      "Buyer-seller and support chat powered by Socket.io with persistent REST message history.",
  },
  {
    title: "Advisor & Compare",
    href: "/products",
    owner: "Habibur + Team",
    phase: "Phase 4 — Planned",
    status: "warning" as const,
    icon: Scale,
    description:
      "Natural-language product recommendations and side-by-side specification comparison in /ai.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 sm:p-12">
        <div className="max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Phase 1 Active</Badge>
            <span className="font-mono text-xs text-[var(--ink-secondary)]">
              EDITORIAL COMMERCE ARCHITECTURE
            </span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-5xl">
            ShopAI — Full-Stack Commerce with Advisor &amp; Compare
          </h1>
          <p className="text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
            Built collaboratively by Habibur Rahman, Faiyaz, Jabir, and Rishi.
            Phase 1 backend APIs, JWT refresh authentication, and route shells
            are live and ready for Phase 2–4 feature development.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/login">
              <Button size="lg">
                Sign In / Try Demo Account
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link href="/products">
              <Button size="lg" variant="outline">
                Browse Catalog Shell
              </Button>
            </Link>
            <Link href="/orders">
              <Button size="lg" variant="secondary">
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
                Orders
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
              Platform Modules &amp; Team Ownership
            </h2>
            <p className="text-sm text-[var(--ink-secondary)]">
              Every route shell is pre-wired to the shared API client, auth
              context, and editorial design tokens.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--ink-secondary)]">
            6 MODULES / 4 PHASES
          </span>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link key={mod.title} href={mod.href} className="group block">
                <Card className="h-full transition-colors duration-150 group-hover:border-[var(--accent-primary)]">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <Badge variant={mod.status}>{mod.phase}</Badge>
                    </div>
                    <CardTitle className="flex items-center justify-between pt-2 text-base">
                      <span>{mod.title}</span>
                      <ArrowUpRight
                        className="h-4 w-4 text-[var(--ink-secondary)] transition-colors duration-150 group-hover:text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    </CardTitle>
                    <CardDescription>Owner: {mod.owner}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {mod.description}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
