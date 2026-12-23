import { Linkedin, Twitter } from 'lucide-react';
import { ikUrl } from '../../../config/images';
import { Card } from '../../common/Card';
import { ImageWithFallback } from '../../common/ImageWithFallback';

export function SpeakerCard({ speaker }) {
  return (
    <Card hover className="flex flex-col overflow-hidden p-0 text-center">
      <ImageWithFallback
        src={ikUrl(speaker.image, { w: 480, h: 480, q: 80 })}
        alt={`${speaker.name} — ${speaker.role}`}
        width={480}
        height={480}
        containerClassName="aspect-square w-full border-b border-border"
      />

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-heading text-lg font-bold text-text">{speaker.name}</h3>
        <p className="mt-0.5 text-sm font-medium text-accent">{speaker.role}</p>
        <p className="text-xs text-text-muted">{speaker.company}</p>

        <p className="mt-3 flex-1 text-xs italic text-text-muted">“{speaker.topic}”</p>

        <div className="mt-4 flex justify-center gap-3 border-t border-border/70 pt-3">
          {speaker.linkedin && (
            <a
              href={speaker.linkedin}
              target="_blank"
              rel="noreferrer"
              aria-label={`${speaker.name} LinkedIn`}
              className="text-text-muted transition-colors hover:text-accent"
            >
              <Linkedin className="h-4 w-4" />
            </a>
          )}
          {speaker.twitter && (
            <a
              href={speaker.twitter}
              target="_blank"
              rel="noreferrer"
              aria-label={`${speaker.name} Twitter`}
              className="text-text-muted transition-colors hover:text-accent"
            >
              <Twitter className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
