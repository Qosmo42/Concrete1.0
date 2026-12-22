import { ArrowUp } from 'lucide-react';
import { PROFILE } from '../data/portfolioData';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <p className="footer-copy">
          Designed by {PROFILE.fullName}

        </p>

        <div className="footer-links">
          <a href="#about">About</a>
          <a href="#skills">Skills</a>
          <a href="#projects">Projects</a>
          <a href="#contact">Contact</a>
          <a
            href={PROFILE.socials.github.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <a href="#hero" aria-label="Back to top" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            Top
            <ArrowUp size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
