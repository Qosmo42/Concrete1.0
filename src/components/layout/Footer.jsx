import { Github, Instagram, Linkedin, Twitter } from 'lucide-react';
import { SITE_CONFIG } from '../../config/site';
import { NAV_LINKS } from '../../data/navLinks';
import { Container } from '../common/Container';

export function Footer() {
  const socials = [
    { icon: Linkedin, href: SITE_CONFIG.socialLinks.linkedin, label: 'LinkedIn' },
    { icon: Instagram, href: SITE_CONFIG.socialLinks.instagram, label: 'Instagram' },
    { icon: Twitter, href: SITE_CONFIG.socialLinks.twitter, label: 'Twitter' },
    { icon: Github, href: SITE_CONFIG.socialLinks.github, label: 'GitHub' },
  ];

  return (
    <footer className="border-t border-border bg-surface/60 py-12">
      <Container>
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2.5 font-heading text-lg font-bold text-text">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 border border-accent/30 text-accent text-sm font-bold">
                I6
              </span>
              <span>{SITE_CONFIG.eventName}</span>
            </div>
            <p className="mt-2 max-w-sm text-sm text-text-muted">
              Organized by the {SITE_CONFIG.organizer}, {SITE_CONFIG.collegeName}.
            </p>
          </div>

          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Footer navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                className="text-sm text-text-muted transition-colors hover:text-accent"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {socials.map(({ icon: Icon, href, label }) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label={label}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-elevated text-text-muted transition-colors hover:border-accent/40 hover:text-accent"
              >
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        <div className="mt-8 border-t border-border/60 pt-6 text-center text-xs text-text-muted">
          © {new Date().getFullYear()} {SITE_CONFIG.eventName} — {SITE_CONFIG.organizer}. All rights
          reserved.
        </div>
      </Container>
    </footer>
  );
}
