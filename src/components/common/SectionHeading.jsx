import { cn } from '../../utils/cn';

export function SectionHeading({ eyebrow, title, subtitle, align = 'center', className = '' }) {
  return (
    <div
      className={cn(
        'mb-12 max-w-2xl',
        align === 'center' ? 'mx-auto text-center' : 'text-left',
        className
      )}
    >
      {eyebrow && (
        <span className="mb-2 inline-block text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
          {eyebrow}
        </span>
      )}
      <h2 className="font-heading text-3xl font-bold tracking-tight text-text sm:text-4xl">
        {title}
      </h2>
      {subtitle && <p className="mt-3 text-base text-text-muted sm:text-lg">{subtitle}</p>}
    </div>
  );
}
