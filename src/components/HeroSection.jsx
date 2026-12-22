import { ArrowDownRight, Download, Mail } from 'lucide-react';
import { PROFILE } from '../data/portfolioData';
import BackendFlowVisual from './BackendFlowVisual';
import { GitHubIcon, LinkedInIcon } from './BrandIcons';

export default function HeroSection() {
  return (
    <section id="hero" className="hero-section">
      <div className="container hero-grid">
        <div>
          <div className="hero-status-pill">
            <span className="status-dot" aria-hidden="true" />
            <span>{PROFILE.role} · PVPSIT &apos;28</span>
          </div>

          <h1 className="hero-greeting">{PROFILE.heroGreeting}</h1>
          <p className="hero-tagline">{PROFILE.heroTagline}</p>
          <p className="hero-intro">{PROFILE.heroIntro}</p>

          <div className="hero-cta-row">
            <a href="#projects" className="btn btn-primary">
              View Projects
              <ArrowDownRight size={17} aria-hidden="true" />
            </a>

            <a
              href={PROFILE.resume.pdfPath}
              download={PROFILE.resume.fileName}
              className="btn btn-secondary"
            >
              <Download size={16} aria-hidden="true" />
              Download Resume
            </a>

            <a href="#contact" className="btn btn-secondary">
              <Mail size={16} aria-hidden="true" />
              Contact Me
            </a>
          </div>

          <div className="hero-social-row">
            <span className="hero-social-label">Find me on</span>
            <a
              href={PROFILE.socials.github.url}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-pill-link"
              aria-label="GitHub profile (opens in a new tab)"
            >
              <GitHubIcon size={16} />
              <span>GitHub</span>
            </a>

            <a
              href={PROFILE.socials.linkedin.url}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-pill-link"
              aria-label="LinkedIn profile (opens in a new tab)"
            >
              <LinkedInIcon size={16} />
              <span>LinkedIn</span>
            </a>
          </div>
        </div>

        <BackendFlowVisual />
      </div>
    </section>
  );
}
