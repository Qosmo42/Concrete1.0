import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SCHEDULE_TABS } from '../../../data/schedule';
import { Container } from '../../common/Container';
import { ScheduleTabs } from './ScheduleTabs';

export function Schedule() {
  const [activeTabId, setActiveTabId] = useState(SCHEDULE_TABS[0].id);
  const currentTab = SCHEDULE_TABS.find((t) => t.id === activeTabId) || SCHEDULE_TABS[0];

  return (
    <section
      id="schedule"
      className="relative overflow-hidden border-y border-border/60 bg-bg py-24 sm:py-28"
    >
      {/* Subtle grid & radial glow backdrop */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgb(var(--color-border) / 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgb(var(--color-border) / 0.45) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-secondary/10 blur-3xl" />

      <Container>
        <div className="mb-10 text-center">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-secondary sm:text-4xl">
            Event Schedule
          </h2>
          <div className="mx-auto mt-3 h-1 w-12 rounded-full bg-secondary/80" />
        </div>

        <ScheduleTabs
          tabs={SCHEDULE_TABS}
          activeTabId={activeTabId}
          onSelect={setActiveTabId}
        />

        <div className="mx-auto max-w-3xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="rounded-card border border-border/80 bg-surface/75 p-8 text-center shadow-soft backdrop-blur-md sm:p-12"
            >
              <h3 className="font-heading text-2xl font-bold text-secondary sm:text-3xl">
                {currentTab.title}
              </h3>
              <p className="mt-5 text-sm leading-relaxed text-text-muted sm:text-base">
                {currentTab.description}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </Container>
    </section>
  );
}
