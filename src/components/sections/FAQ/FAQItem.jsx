import { ChevronDown } from 'lucide-react';
import { cn } from '../../../utils/cn';

export function FAQItem({ faq, isOpen, onToggle }) {
  return (
    <div className="rounded-card border border-border bg-surface/90 transition-colors hover:border-border/80">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`faq-panel-${faq.id}`}
        id={`faq-btn-${faq.id}`}
        className="flex w-full items-center justify-between gap-4 p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-card"
      >
        <span className="font-heading text-base font-semibold text-text">{faq.question}</span>
        <ChevronDown
          className={cn(
            'h-5 w-5 shrink-0 text-accent transition-transform duration-200',
            isOpen && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={`faq-panel-${faq.id}`}
          role="region"
          aria-labelledby={`faq-btn-${faq.id}`}
          className="border-t border-border/60 px-5 pb-5 pt-3 text-sm leading-relaxed text-text-muted"
        >
          {faq.answer}
        </div>
      )}
    </div>
  );
}
