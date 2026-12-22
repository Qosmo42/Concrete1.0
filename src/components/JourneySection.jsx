import { JOURNEY_MILESTONES } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import SectionHeader from './SectionHeader';

export default function JourneySection() {
  const { ref, isVisible } = useReveal();

  return (
    <section id="journey" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="04 // Experience & Learning Journey"
          title="Growing through hands-on engineering."
          subtitle="A transparent look at what I have built, what I am actively studying, and how I strengthen my software engineering fundamentals."
        />

        <div ref={ref} className={`journey-timeline reveal ${isVisible ? 'is-visible' : ''}`}>
          {JOURNEY_MILESTONES.map((milestone) => (
            <article key={milestone.title} className="surface-card journey-card">
              <span className="journey-node" aria-hidden="true" />
              <span className="journey-phase">{milestone.phase}</span>
              <h3 className="journey-title">{milestone.title}</h3>
              <p className="journey-desc">{milestone.description}</p>
              <div className="journey-tags">
                {milestone.tags.map((tag) => (
                  <span key={tag} className="tech-pill">
                    {tag}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
