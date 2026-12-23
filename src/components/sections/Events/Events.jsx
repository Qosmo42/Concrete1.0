import { lazy, Suspense, useState } from 'react';
import { EVENTS, EVENT_CATEGORIES } from '../../../data/events';
import { Container } from '../../common/Container';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';
import { EventCard } from './EventCard';
import { EventFilters } from './EventFilters';

const EventModal = lazy(() => import('./EventModal'));

export function Events() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const filteredEvents =
    activeCategory === 'All'
      ? EVENTS
      : EVENTS.filter((event) => event.category === activeCategory);

  return (
    <section id="events" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Competitions & Workshops"
          title="Curated Tracks for Builders & Strategists"
          subtitle="Filter by track to explore problem statements, prize pools, and participation guidelines."
        />

        <EventFilters
          categories={EVENT_CATEGORIES}
          activeCategory={activeCategory}
          onSelect={setActiveCategory}
        />

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredEvents.map((event, idx) => (
            <Reveal key={event.id} delay={idx * 0.05}>
              <EventCard event={event} onSelect={setSelectedEvent} />
            </Reveal>
          ))}
        </div>
      </Container>

      <Suspense fallback={null}>
        {selectedEvent && (
          <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
        )}
      </Suspense>
    </section>
  );
}
