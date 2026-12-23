import Link from "next/link";
import { ArrowUpRight, Layers, PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface RouteShellProps {
  title: string;
  route: string;
  phase: string;
  owner: string;
  description: string;
  endpoints: string[];
  checklist: string[];
}

export function RouteShell({
  title,
  route,
  phase,
  owner,
  description,
  endpoints,
  checklist,
}: RouteShellProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{phase}</Badge>
            <Badge variant="secondary">Owner: {owner}</Badge>
            <Badge variant="outline" className="font-mono">
              {route}
            </Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
            {title}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--ink-secondary)]">
            {description}
          </p>
        </div>
        <Link href="/">
          <Button variant="outline">
            Back to Overview
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              Ready Backend Endpoints
            </CardTitle>
            <CardDescription>
              Use `@/lib/api` — Bearer auth &amp; auto-refresh are pre-wired.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 font-mono text-xs text-[var(--ink-primary)]">
              {endpoints.map((ep) => (
                <li
                  key={ep}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2"
                >
                  {ep}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PackageCheck
                className="h-4 w-4 text-[var(--accent-forest)]"
                aria-hidden="true"
              />
              Planned Module Checklist
            </CardTitle>
            <CardDescription>
              Follow `/docs/DESIGN_SYSTEM.md` and `/docs/HANDOFFS.md`.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-[var(--ink-secondary)]">
              {checklist.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Skeleton Layout Preview</CardTitle>
          <CardDescription>
            Aspect-ratio reserved placeholder ready to be replaced in {phase}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-lg border border-[var(--border-hairline)] p-4"
              >
                <Skeleton className="aspect-[4/3] w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
