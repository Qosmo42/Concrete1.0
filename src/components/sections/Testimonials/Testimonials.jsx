import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Quote } from 'lucide-react';
import { TESTIMONIALS } from '../../../data/testimonials';
import { Card } from '../../common/Card';
import { Container } from '../../common/Container';
import { SectionHeading } from '../../common/SectionHeading';

export function Testimonials() {
  const [index, setIndex] = useState(0);
  const current = TESTIMONIALS[index];

  const prev = () => setIndex((i) => (i === 0 ? TESTIMONIALS.length - 1 : i - 1));
  const next = () => setIndex((i) => (i === TESTIMONIALS.length - 1 ? 0 : i + 1));

  return (
    <section id="testimonials" className="bg-surface/35 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Testimonials"
          title="Voices from Past Editions"
          subtitle="What industry judges, recruiters, and winning delegates say about Inspiria."
        />

        <div className="mx-auto max-w-3xl">
          <Card className="relative overflow-hidden p-8 sm:p-10">
            <Quote className="mb-4 h-8 w-8 text-accent/50" aria-hidden="true" />

            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              >
                <blockquote className="text-lg leading-relaxed text-text sm:text-xl">
                  “{current.quote}”
                </blockquote>

                <div className="mt-6 flex flex-col justify-between gap-4 border-t border-border pt-6 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-heading font-semibold text-text">{current.author}</p>
                    <p className="text-sm text-text-muted">
                      {current.role} • <span className="text-secondary">{current.edition}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={prev}
                      aria-label="Previous testimonial"
                      className="rounded-lg border border-border bg-elevated p-2 text-text-muted transition-colors hover:border-accent/40 hover:text-accent"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={next}
                      aria-label="Next testimonial"
                      className="rounded-lg border border-border bg-elevated p-2 text-text-muted transition-colors hover:border-accent/40 hover:text-accent"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </Card>
        </div>
      </Container>
    </section>
  );
}
