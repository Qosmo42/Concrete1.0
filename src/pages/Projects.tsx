import { useMemo, useState } from 'react';
import { FolderHeart, Plus, Search, SearchX, SlidersHorizontal } from 'lucide-react';
import type { Category, ProjectStatus } from '../types';
import { useApp } from '../lib/AppContext';
import { EmptyState, PageHeader, ProjectCard } from '../components/Common';

export function Projects({ onNewPattern, onOpenProject }: {
  onNewPattern: () => void;
  onOpenProject: (id: string) => void;
}) {
  const { data } = useApp();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'Tous' | ProjectStatus>('Tous');
  const [category, setCategory] = useState<'Tous' | Category>('Tous');

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('fr');
    return [...data.projects]
      .filter((project) => status === 'Tous' || project.status === status)
      .filter((project) => category === 'Tous' || project.category === category)
      .filter((project) => !normalizedQuery || `${project.name} ${project.pattern.stitchName}`.toLocaleLowerCase('fr').includes(normalizedQuery))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [data.projects, query, status, category]);

  return (
    <div>
      <PageHeader
        eyebrow="VOTRE COLLECTION"
        title="Mes projets"
        description="Tous vos patrons, vos rangs et vos notes, réunis au même endroit."
        actions={<button className="button button-primary" onClick={onNewPattern}><Plus size={18} /> Nouveau patron</button>}
      />

      <div className="toolbar project-toolbar">
        <label className="search-field">
          <Search size={18} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un projet ou un point…" aria-label="Rechercher un projet" />
        </label>
        <div className="toolbar-filters">
          <SlidersHorizontal size={17} />
          <select value={status} onChange={(event) => setStatus(event.target.value as 'Tous' | ProjectStatus)} aria-label="Filtrer par statut">
            <option>Tous</option><option>En cours</option><option>À commencer</option><option>Terminé</option>
          </select>
          <select value={category} onChange={(event) => setCategory(event.target.value as 'Tous' | Category)} aria-label="Filtrer par catégorie">
            <option>Tous</option><option>Accessoire</option><option>Vêtement</option><option>Maison</option><option>Amigurumi</option>
          </select>
        </div>
      </div>

      <div className="results-line"><strong>{filtered.length}</strong> projet{filtered.length > 1 ? 's' : ''}<span>·</span> Sauvegarde automatique sur cet appareil</div>

      {filtered.length ? (
        <div className="project-grid projects-page-grid">
          {filtered.map((project) => <ProjectCard key={project.id} project={project} onOpen={() => onOpenProject(project.id)} />)}
        </div>
      ) : data.projects.length ? (
        <EmptyState icon={SearchX} title="Aucun projet ne correspond" description="Essayez un autre mot-clé ou réinitialisez les filtres pour retrouver vos créations." action={<button className="button button-secondary" onClick={() => { setQuery(''); setStatus('Tous'); setCategory('Tous'); }}>Réinitialiser les filtres</button>} />
      ) : (
        <EmptyState icon={FolderHeart} title="Votre collection est prête à grandir" description="Créez un patron à partir de vos mesures et de votre échantillon. Vous pourrez ensuite suivre chaque rang ici." action={<button className="button button-primary" onClick={onNewPattern}><Plus size={17} /> Créer mon premier projet</button>} />
      )}
    </div>
  );
}
