import { TEAM_GROUPS } from '../../../data/team';
import { Container } from '../../common/Container';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';
import { TeamCard } from './TeamCard';

export function Team() {
  return (
    <section id="team" className="bg-surface/35 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Organizing Committee"
          title="The Team Behind Inspiria 6.0"
          subtitle="Led by faculty advisors and student coordinators of the Training & Placement Committee."
        />

        <div className="space-y-12">
          {TEAM_GROUPS.map((group) => (
            <div key={group.group}>
              <h3 className="mb-6 text-center font-heading text-sm font-semibold uppercase tracking-[0.18em] text-secondary">
                {group.group}
              </h3>
              <div className="flex flex-wrap justify-center gap-6">
                {group.members.map((member, idx) => (
                  <Reveal key={member.id} delay={idx * 0.05} className="w-full max-w-[240px]">
                    <TeamCard member={member} />
                  </Reveal>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
