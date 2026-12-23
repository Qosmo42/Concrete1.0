import { X } from 'lucide-react';
import { NAV_LINKS } from '../../data/navLinks';
import { SITE_CONFIG } from '../../config/site';
import { useLockBodyScroll } from '../../hooks/useLockBodyScroll';
import { cn } from '../../utils/cn';
import { Button } from '../common/Button';

export function MobileMenu({ isOpen, onClose, activeId }) {
  useLockBodyScroll(isOpen);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-bg/85 backdrop-blur-md lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <div className="flex h-full flex-col justify-between p-6">
        <div>
          <div className="flex items-center justify-between border-b border-border pb-4">
            <span className="font-heading text-lg font-bold text-text">
              {SITE_CONFIG.eventName}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="rounded-lg border border-border bg-surface p-2 text-text-muted hover:text-text"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="mt-6 flex flex-col gap-2" aria-label="Mobile links">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                onClick={onClose}
                className={cn(
                  'rounded-lg px-4 py-3 text-base font-medium transition-colors',
                  activeId === link.id
                    ? 'bg-accent/15 text-accent'
                    : 'text-text-muted hover:bg-surface hover:text-text'
                )}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <Button as="a" href="#register" onClick={onClose} size="lg" className="w-full">
          Register Now
        </Button>
      </div>
    </div>
  );
}
