import { useState } from 'react';
import { CheckCircle2, ExternalLink, Layers } from 'lucide-react';
import { PROJECTS } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import { GitHubIcon } from './BrandIcons';
import ProjectModal from './ProjectModal';
import SectionHeader from './SectionHeader';

export default function ProjectsSection() {
  const [selectedProject, setSelectedProject] = useState(null);
  const { ref, isVisible } = useReveal();

  return (
    <section id="projects" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="03 // Featured Projects"
          title="Practical software built to solve real problems."
          subtitle="Each project highlights the problem statement, backend/full-stack architecture, key capabilities, and honest development status."
        />

        <div ref={ref} className={`projects-grid reveal ${isVisible ? 'is-visible' : ''}`}>
          {PROJECTS.map((project) => (
            <article
              key={project.id}
              className={`surface-card interactive-card project-card ${
                project.featured ? 'is-featured' : ''
              }`}
            >
              <div className="project-top-row">
                <span className="project-category">{project.category}</span>
                <span className={`status-badge ${project.statusTone}`}>{project.status}</span>
              </div>

              <h3 className="project-title">{project.name}</h3>

              <div className="project-problem-box">
                <span className="project-block-label">Problem Being Solved</span>
                <p className="project-problem-text">{project.problem}</p>
              </div>

              <p className="project-desc">{project.description}</p>

              <ul className="project-features" aria-label={`${project.name} key features`}>
                {project.features.map((feature) => (
                  <li key={feature} className="project-feature-item">
                    <CheckCircle2 size={15} className="project-feature-icon" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="project-tech-list" aria-label={`${project.name} technologies`}>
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
                      GitHub Repo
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
                      Live Demo
                    </a>
                  ) : null}
                </div>

                <button
                  type="button"
                  className="btn btn-ghost project-link-btn"
                  onClick={() => setSelectedProject(project)}
                >
                  <Layers size={15} aria-hidden="true" />
                  Architecture Notes
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      {selectedProject ? (
        <ProjectModal project={selectedProject} onClose={() => setSelectedProject(null)} />
      ) : null}
    </section>
  );
}
