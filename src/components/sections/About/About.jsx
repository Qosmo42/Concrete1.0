import { Compass, Cpu, Sparkles } from 'lucide-react';
import { IMAGES, ikUrl } from '../../../config/images';
import { SITE_CONFIG } from '../../../config/site';
import { Container } from '../../common/Container';
import { ImageWithFallback } from '../../common/ImageWithFallback';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';
import { HighlightCard } from './HighlightCard';

const PILLARS = [
  {
    icon: Cpu,
    title: 'Innovate',
    description:
      'Solve high-impact engineering and product challenges mentored by industry architects.',
  },
  {
    icon: Compass,
    title: 'Integrate',
    description:
      'Bridge technical execution with strategic management, finance, and go-to-market thinking.',
  },
  {
    icon: Sparkles,
    title: 'Inspire',
    description:
      'Connect with corporate leaders, alumni founders, and peers from 45+ institutions.',
  },
];

export function About() {
  return (
    <section id="about" className="py-20 sm:py-24">
      <Container>
        <Reveal>
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <SectionHeading
                eyebrow="About The Symposium"
                title={`Bridging Campus Talent & Corporate Leadership`}
                subtitle={`${SITE_CONFIG.eventName} is the flagship annual techno-management symposium curated by the ${SITE_CONFIG.organizer} at ${SITE_CONFIG.collegeName}.`}
                align="left"
                className="mb-6"
              />
              <p className="text-base leading-relaxed text-text-muted">
                Designed to mirror real-world industry rigor, the two-day conclave brings together
                competitive hackathons, boardroom case studies, quantitative challenges, and
                executive keynotes under one roof.
              </p>
            </div>

            <div className="overflow-hidden rounded-card border border-border shadow-soft">
              <ImageWithFallback
                src={ikUrl(IMAGES.aboutMain, { w: 800, h: 520, q: 80 })}
                alt="Delegates collaborating at Inspiria Symposium"
                width={800}
                height={520}
                containerClassName="aspect-[16/10] w-full"
              />
            </div>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((pillar, idx) => (
            <Reveal key={pillar.title} delay={idx * 0.08}>
              <HighlightCard {...pillar} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
