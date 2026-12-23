import { Linkedin } from 'lucide-react';
import { ikUrl } from '../../../config/images';
import { Card } from '../../common/Card';
import { ImageWithFallback } from '../../common/ImageWithFallback';

export function TeamCard({ member }) {
  return (
    <Card hover className="flex flex-col items-center p-5 text-center">
      <ImageWithFallback
        src={ikUrl(member.image, { w: 280, h: 280, q: 80 })}
        alt={member.name}
        width={112}
        height={112}
        containerClassName="mb-4 h-28 w-28 rounded-full border-2 border-accent/30"
      />
      <h4 className="font-heading text-base font-bold text-text">{member.name}</h4>
      <p className="mt-0.5 text-xs font-medium text-accent">{member.role}</p>

      {member.linkedin && (
        <a
          href={member.linkedin}
          target="_blank"
          rel="noreferrer"
          aria-label={`${member.name} LinkedIn`}
          className="mt-3 text-text-muted transition-colors hover:text-accent"
        >
          <Linkedin className="h-4 w-4" />
        </a>
      )}
    </Card>
  );
}
