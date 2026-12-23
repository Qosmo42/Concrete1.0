import { SPONSOR_TIERS } from '../../../data/sponsors';
import { Container } from '../../common/Container';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';
import { SponsorTier } from './SponsorTier';

export function Sponsors() {
  return (
    <section id="sponsors" className="bg-surface/35 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Our Partners"
          title="Backed by Industry Pioneers"
          subtitle="Organizations that empower student innovation and career readiness."
        />

        <div className="space-y-12">
          {SPONSOR_TIERS.map((group, idx) => (
            <Reveal key={group.tier} delay={idx * 0.06}>
              <SponsorTier tier={group.tier} items={group.items} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
