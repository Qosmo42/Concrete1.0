import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Box, House, Layers3, Shirt, ShoppingBag } from 'lucide-react';
import type { Category, Difficulty, Project } from '../types';
import { formatDate } from '../lib/utils';
import { getStitch } from '../data/stitches';
import { useApp } from '../lib/AppContext';
import { Plus } from 'lucide-react';
import { getPatternShape } from '../lib/patternChart';

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  return (
    <div className="progress-track" aria-label={`Progression : ${value} %`}>
      <span style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} />
    </div>
  );
}

export function DifficultyBadge({ level }: { level: Difficulty }) {
  const className = level === 'Débutant' ? 'beginner' : level === 'Intermédiaire' ? 'intermediate' : 'advanced';
  return <span className={`difficulty-badge ${className}`}>{level}</span>;
}

export function CategoryIcon({ category, size = 22 }: { category: Category; size?: number }) {
  const icons: Record<Category, LucideIcon> = {
    Accessoire: ShoppingBag,
    Vêtement: Shirt,
    Maison: House,
    Amigurumi: Box,
  };
  const Icon = icons[category] ?? Layers3;
  return <Icon size={size} strokeWidth={1.7} />;
}

export function StitchSymbol({ symbol, color, abbreviation, size = 'medium' }: {
  symbol: string;
  color: string;
  abbreviation?: string;
  size?: 'small' | 'medium' | 'large';
}) {
  return (
    <div
      className={`stitch-symbol stitch-symbol-${size}`}
      style={{ '--stitch-color': color } as CSSProperties}
      aria-hidden="true"
    >
      <span>{symbol}</span>
      {abbreviation && <small>{abbreviation}</small>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon size={28} strokeWidth={1.5} /></div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ProjectCard({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const { updateProject, notify } = useApp();
  const progress = project.totalRows ? Math.round((project.currentRow / project.totalRows) * 100) : 0;
  const stitch = getStitch(project.stitchId);
  const circle = getPatternShape(project.pattern) === 'circle';
  const rowNoun = circle ? 'Tour' : 'Rang';

  const increment = () => {
    const currentRow = Math.min(project.totalRows, project.currentRow + 1);
    updateProject(project.id, {
      currentRow,
      status: currentRow >= project.totalRows ? 'Terminé' : 'En cours',
    });
    if (currentRow >= project.totalRows) notify('Bravo, ce projet est terminé !');
  };

  return (
    <article className="project-card" style={{ '--project-color': project.color } as CSSProperties}>
      <button className="project-card-main" onClick={onOpen} aria-label={`Ouvrir ${project.name}`}>
        <div className="project-visual">
          <span className="project-category-icon"><CategoryIcon category={project.category} size={28} /></span>
          <span className="project-stitch">{stitch.symbol}</span>
          <span className="project-status">{project.status}</span>
        </div>
        <div className="project-card-body">
          <div className="project-card-title">
            <div>
              <span className="project-category">{project.category}</span>
              <h3>{project.name}</h3>
            </div>
            <DifficultyBadge level={project.difficulty} />
          </div>
          <p>{stitch.name} · Crochet {project.hookSize} mm</p>
          <div className="project-progress-label">
            <span>{rowNoun} {project.currentRow} sur {project.totalRows}</span>
            <strong>{progress} %</strong>
          </div>
          <ProgressBar value={progress} color={project.color} />
          <small>Modifié le {formatDate(project.updatedAt)}</small>
        </div>
      </button>
      {project.status !== 'Terminé' && (
        <button className="project-increment" onClick={increment} aria-label={`Valider le ${circle ? 'tour' : 'rang'} suivant de ${project.name}`} title={`Valider le ${circle ? 'tour' : 'rang'} suivant`}>
          <Plus size={17} />
          <span>{rowNoun} suivant</span>
        </button>
      )}
    </article>
  );
}
