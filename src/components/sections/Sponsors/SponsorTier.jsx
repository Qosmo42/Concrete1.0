import { ikUrl } from '../../../config/images';
import { ImageWithFallback } from '../../common/ImageWithFallback';

export function SponsorTier({ tier, items }) {
  return (
    <div className="space-y-4">
      <h3 className="text-center font-heading text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
        {tier}
      </h3>
      <div className="flex flex-wrap items-center justify-center gap-6">
        {items.map((sponsor) => (
          <a
            key={sponsor.id}
            href={sponsor.url}
            target="_blank"
            rel="noreferrer"
            aria-label={sponsor.name}
            className="group flex h-24 w-48 items-center justify-center rounded-card border border-border bg-surface/80 p-4 transition-all hover:border-accent/40 hover:bg-elevated"
          >
            <ImageWithFallback
              src={ikUrl(sponsor.logo, { w: 320, h: 120, q: 80 })}
              alt={sponsor.name}
              width={160}
              height={60}
              containerClassName="h-14 w-36 rounded-md bg-transparent"
              className="object-contain opacity-85 transition-opacity group-hover:opacity-100"
            />
          </a>
        ))}
      </div>
    </div>
  );
}
