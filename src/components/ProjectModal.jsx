import { useEffect } from 'react';
import { CheckCircle2, ExternalLink, X } from 'lucide-react';
import { GitHubIcon } from './BrandIcons';

export default function ProjectModal({ project, onClose }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!project) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <span className={`status-badge ${project.statusTone}`} style={{ marginBottom: 10 }}>
              {project.status}
            </span>
            <h3 id="project-modal-title" className="project-title" style={{ marginBottom: 4 }}>
              {project.name}
            </h3>
            <span className="project-category">{project.category}</span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close project details"
          >
            <X size={18} />
          </button>
        </div>

        <div className="project-problem-box">
          <span className="project-block-label">Problem Statement</span>
          <p className="project-problem-text">{project.problem}</p>
        </div>

        <p className="project-desc">{project.description}</p>

        <div className="about-goal-box" style={{ marginBottom: 18 }}>
          <span className="about-goal-label">System &amp; Backend Notes</span>
          <p className="about-goal-text">{project.architectureNote}</p>
        </div>

        <span className="meta-label" style={{ marginBottom: 10 }}>
          Key Capabilities
        </span>
        <ul className="project-features" style={{ gridTemplateColumns: '1fr' }}>
          {project.features.map((feature) => (
            <li key={feature} className="project-feature-item">
              <CheckCircle2 size={15} className="project-feature-icon" aria-hidden="true" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>

        <span className="meta-label" style={{ marginBottom: 8 }}>
          Stack
        </span>
        <div className="project-tech-list">
          {project.technologies.map((tech) => (
            <span key={tech} className="tech-pill">
              {tech}
            </span>
          ))}
        </div>

        <div className="project-footer">
          <div className="project-links">
            {project.githubUrl ? (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary project-link-btn"
              >
                <GitHubIcon size={15} />
                View Source
              </a>
            ) : null}
            {project.liveUrl ? (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary project-link-btn"
              >
                <ExternalLink size={15} aria-hidden="true" />
                Open Live Demo
              </a>
            ) : null}
          </div>
          <button type="button" className="btn btn-ghost project-link-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
