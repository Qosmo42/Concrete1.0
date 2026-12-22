import { WORKFLOW_STEPS } from '@/data/landing';
import { Container, SectionHeading } from '@/components/ui';

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="bg-cream-100 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="How It Works"
          title="A clear three-step discovery flow"
          description="When the backend API, AI assistant, and Swiggy MCP bridge are connected in subsequent phases, every query will follow this structured path."
        />

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {WORKFLOW_STEPS.map((item, idx) => (
            <div
              key={item.step}
              className="relative flex flex-col justify-between rounded-2xl border border-cream-300 bg-white p-7 shadow-[var(--shadow-soft)]"
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 font-display text-sm font-extrabold text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.7)]">
                    {item.step}
                  </span>
                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <span
                      className="hidden h-px flex-1 ml-4 bg-gradient-to-r from-brand-300 to-cream-300 lg:block"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-xl font-bold tracking-tight text-ink-900">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-ink-500">{item.description}</p>
                </div>
              </div>

              <p className="mt-6 border-t border-cream-200 pt-4 font-mono text-xs text-brand-700">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
