import { Card } from '../../common/Card';

export function HighlightCard({ icon: Icon, title, description }) {
  return (
    <Card hover className="flex flex-col gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-heading text-lg font-semibold text-text">{title}</h3>
      <p className="text-sm leading-relaxed text-text-muted">{description}</p>
    </Card>
  );
}
