import { ArrowUpRight, Sparkles } from 'lucide-react';
import { Button, Container } from '@/components/ui';

export function StatusCtaSection() {
  return (
    <section className="bg-white py-20 sm:py-24">
      <Container>
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-600 to-brand-800 px-6 py-14 text-center shadow-[var(--shadow-warm)] sm:px-12 sm:py-16">
          {/* Subtle decorative radial highlights */}
          <div
            className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-white/10 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-brand-300/25 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Foundation Complete · Ready For Phase 2
            </span>

            <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Clean frontend first.{' '}
              <span className="font-editorial font-medium text-brand-100">Real integrations</span>{' '}
              next.
            </h2>

            <p className="max-w-xl text-sm leading-relaxed text-brand-50/95 sm:text-base">
              With the Vite, React, TypeScript, and Tailwind CSS architecture verified, CampusBite AI is ready to connect to a real backend API, AI recommendation engine, and backend-proxied Swiggy MCP server.
            </p>

            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <Button
                href="#preview"
                variant="outline"
                size="lg"
                className="border-white bg-white text-brand-700 hover:bg-cream-50 hover:border-cream-100"
              >
                Inspect Query Preview
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                href="#top"
                variant="ghost"
                size="lg"
                className="text-white hover:bg-white/15 hover:text-white"
              >
                Back to Top
              </Button>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
