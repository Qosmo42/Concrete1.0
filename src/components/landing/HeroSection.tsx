import { ArrowRight, CheckCircle2, Layers } from 'lucide-react';
import heroSpread from '@/assets/hero-spread.jpg';
import { HERO_HIGHLIGHTS } from '@/data/landing';
import { Badge, Button, Container } from '@/components/ui';

export function HeroSection() {
  return (
    <section
      id="top"
      className="surface-warm-glow relative overflow-hidden pb-16 pt-10 sm:pb-24 sm:pt-14 lg:pb-28 lg:pt-16"
    >
      <Container>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left editorial copy */}
          <div className="flex flex-col items-start gap-6 lg:col-span-6">
            <Badge variant="outline" className="py-1.5 px-3.5 shadow-xs">
              <span className="h-2 w-2 rounded-full bg-brand-500" aria-hidden="true" />
              Initial Frontend Preview · Integration Ready
            </Badge>

            <h1 className="text-4xl font-extrabold tracking-tight text-ink-900 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
              Campus meal discovery,{' '}
              <span className="font-editorial font-medium text-brand-600">thoughtfully</span>{' '}
              designed.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-ink-500 sm:text-lg">
              CampusBite AI brings a clean, warm food-tech interface built to help students find meals that fit their cravings, diet, and budget—architected cleanly for upcoming backend API, AI, and Swiggy MCP integrations.
            </p>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button href="#how-it-works" variant="primary" size="lg">
                Explore How It Works
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button href="#architecture" variant="outline" size="lg">
                <Layers className="h-4 w-4 text-brand-600" aria-hidden="true" />
                View Architecture
              </Button>
            </div>

            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-2 text-sm text-ink-700">
              {HERO_HIGHLIGHTS.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right visual frame */}
          <div className="relative lg:col-span-6">
            <div className="relative mx-auto max-w-xl lg:max-w-none">
              {/* Soft warm offset accent behind photo */}
              <div
                className="pointer-events-none absolute -bottom-4 -right-4 hidden h-full w-full rounded-[2rem] border border-brand-200/80 bg-brand-100/60 sm:block"
                aria-hidden="true"
              />

              <div className="relative overflow-hidden rounded-[2rem] border border-white/90 bg-white p-2 shadow-[var(--shadow-warm)]">
                <img
                  src={heroSpread}
                  alt="Artisan grain bowl with roasted sweet potato and avocado beside a grilled spiced paneer wrap and iced citrus tea on warm cream linen"
                  className="aspect-[4/3] w-full rounded-[1.5rem] object-cover"
                />
              </div>

              {/* Honest build-status overlay pill */}
              <div className="absolute -bottom-5 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-xs">
                <div className="flex items-center gap-3 rounded-2xl border border-cream-300 bg-white/95 px-4 py-3 shadow-[var(--shadow-card)] backdrop-blur-sm">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Layers className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                      Build Status
                    </p>
                    <p className="truncate text-sm font-bold text-ink-900">
                      UI Ready · Live APIs Pending
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
