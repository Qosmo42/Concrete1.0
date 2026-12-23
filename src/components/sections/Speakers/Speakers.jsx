import { SPEAKERS } from '../../../data/speakers';
import { Container } from '../../common/Container';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';
import { SpeakerCard } from './SpeakerCard';

export function Speakers() {
  return (
    <section id="speakers" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Keynote Speaker"
          title="Learn from Industry Leadership"
          subtitle="Gain actionable insights on scaling technology and navigating your career."
        />

        <div className="mx-auto max-w-sm">
          {SPEAKERS.map((speaker, idx) => (
            <Reveal key={speaker.id} delay={idx * 0.06}>
              <SpeakerCard speaker={speaker} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
