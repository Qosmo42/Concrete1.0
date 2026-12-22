import { useEffect } from 'react';
import { Download, ExternalLink, X } from 'lucide-react';
import { CODING_PROFILES, PROFILE, PROJECTS, SKILL_CATEGORIES } from '../data/portfolioData';

export default function ResumeModal({ isOpen, onClose }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <span className="section-eyebrow" style={{ marginBottom: 6 }}>
              Resume Preview
            </span>
            <h3 id="resume-modal-title" className="project-title" style={{ marginBottom: 4 }}>
              {PROFILE.fullName}
            </h3>
            <span className="project-category">
              {PROFILE.role} · {PROFILE.education.college} ({PROFILE.education.graduationYear})
            </span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close resume preview"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 20 }}>
          <div>
            <span className="meta-label">Contact</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <a href={`mailto:${PROFILE.socials.email.address}`} className="tech-pill">
                {PROFILE.socials.email.address}
              </a>
              <a
                href={PROFILE.socials.github.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tech-pill"
              >
                GitHub: {PROFILE.socials.github.handle}{' '}
                <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
              </a>
              <a
                href={PROFILE.socials.linkedin.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tech-pill"
              >
                LinkedIn: {PROFILE.socials.linkedin.handle}{' '}
                <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
              </a>
            </div>
          </div>

          <div>
            <span className="meta-label">Education</span>
            <p className="project-desc" style={{ margin: 0 }}>
              {PROFILE.education.degree} — {PROFILE.education.college} (Expected{' '}
              {PROFILE.education.graduationYear})
            </p>
          </div>

          <div>
            <span className="meta-label">Technical Skills</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SKILL_CATEGORIES.map((cat) => (
                <div key={cat.id} style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{cat.title}:</strong>{' '}
                  {cat.items.map((item) => item.name).join(', ')}
                </div>
              ))}
            </div>
          </div>

          <div>
            <span className="meta-label">Projects</span>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                color: 'var(--text-secondary)',
                fontSize: '0.88rem',
              }}
            >
              {PROJECTS.map((project) => (
                <li key={project.id} style={{ marginBottom: 6 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{project.name}</strong> (
                  {project.status}) — {project.technologies.join(', ')}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <span className="meta-label">Coding Profiles</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {CODING_PROFILES.map((cp) => (
                <a
                  key={cp.id}
                  href={cp.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tech-pill"
                >
                  {cp.platform}: {cp.handle}{' '}
                  <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="project-footer">
          <a
            href={PROFILE.resume.pdfPath}
            download={PROFILE.resume.fileName}
            className="btn btn-primary project-link-btn"
          >
            <Download size={15} aria-hidden="true" />
            Download PDF
          </a>
          <button type="button" className="btn btn-ghost project-link-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
