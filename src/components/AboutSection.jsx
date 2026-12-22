import { GraduationCap } from 'lucide-react';
import { ABOUT_COPY, PROFILE } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import SectionHeader from './SectionHeader';

export default function AboutSection() {
  const { ref: leftRef, isVisible: leftVisible } = useReveal();
  const { ref: rightRef, isVisible: rightVisible } = useReveal();

  return (
    <section id="about" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="01 // About Me"
          title="Curious about how systems work beneath the surface."
          subtitle="Focused on backend architecture, clean database design, and practical full-stack software."
        />

        <div className="about-grid">
          <article
            ref={leftRef}
            className={`surface-card about-narrative reveal ${leftVisible ? 'is-visible' : ''}`}
          >
            {ABOUT_COPY.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 28)}>{paragraph}</p>
            ))}

            <div className="about-goal-box">
              <span className="about-goal-label">Professional Goal</span>
              <p className="about-goal-text">{PROFILE.goal}</p>
            </div>
          </article>

          <aside
            ref={rightRef}
            className={`surface-card about-meta-card reveal ${rightVisible ? 'is-visible' : ''}`}
            aria-label="Education and core interests"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span className="skill-cat-icon" aria-hidden="true">
                <GraduationCap size={18} />
              </span>
              <div>
                <h3 className="skill-cat-title" style={{ margin: 0 }}>
                  Academic Snapshot
                </h3>
                <p className="skill-cat-sub" style={{ margin: 0 }}>
                  Undergraduate Engineering Profile
                </p>
              </div>
            </div>

            <div className="meta-list">
              {ABOUT_COPY.highlights.map((item) => (
                <div key={item.label} className="meta-item">
                  <span className="meta-label">{item.label}</span>
                  <span className="meta-value">{item.value}</span>
                </div>
              ))}
            </div>

            <div>
              <span className="meta-label" style={{ marginBottom: '8px' }}>
                Core Engineering Interests
              </span>
              <div className="interest-tags">
                {PROFILE.interests.map((interest) => (
                  <span key={interest} className="interest-tag">
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
