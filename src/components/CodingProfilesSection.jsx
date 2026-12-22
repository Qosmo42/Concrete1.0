import { ArrowUpRight, Award, Code, TerminalSquare } from 'lucide-react';
import { CODING_PROFILES } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import SectionHeader from './SectionHeader';

const PROFILE_ICONS = {
  leetcode: Code,
  codechef: TerminalSquare,
  hackerrank: Award,
};

export default function CodingProfilesSection() {
  const { ref, isVisible } = useReveal();

  return (
    <section id="profiles" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="05 // Achievements & Coding Profiles"
          title="Consistent practice on competitive & DSA platforms."
          subtitle="Explore my verified coding profiles directly on each platform."
        />

        <div ref={ref} className={`profiles-grid reveal ${isVisible ? 'is-visible' : ''}`}>
          {CODING_PROFILES.map((profile) => {
            const Icon = PROFILE_ICONS[profile.id] || Code;
            return (
              <a
                key={profile.id}
                href={profile.url}
                target="_blank"
                rel="noopener noreferrer"
                className="surface-card interactive-card profile-card"
                aria-label={`${profile.platform} profile ${profile.handle} (opens in a new tab)`}
              >
                <div className="profile-card-top">
                  <span className="profile-icon-box" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <ArrowUpRight size={18} className="profile-external-arrow" aria-hidden="true" />
                </div>

                <h3 className="profile-name">{profile.platform}</h3>
                <span className="profile-handle">{profile.handle}</span>
                <p className="profile-focus">{profile.focus}</p>

                <span className="profile-cta">
                  Open Profile
                  <ArrowUpRight size={14} aria-hidden="true" />
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
