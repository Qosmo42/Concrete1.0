import { useMemo, useState } from 'react';
import {
  ArrowRight, Files, FolderHeart, Grid3X3, Lightbulb, LibraryBig,
  ListOrdered, Plus, Shapes, Sparkles, WandSparkles,
} from 'lucide-react';
import type { View } from '../types';
import { useApp } from '../lib/AppContext';
import { templates } from '../data/templates';
import { getStitch } from '../data/stitches';
import { EmptyState, PageHeader, ProjectCard, StitchSymbol } from '../components/Common';

export function Dashboard({ onNavigate, onOpenProject, onQuickGenerate }: {
  onNavigate: (view: View) => void;
  onOpenProject: (id: string) => void;
  onQuickGenerate: (templateId: string) => void;
}) {
  const { data } = useApp();
  const [templateId, setTemplateId] = useState('echarpe');
  const recentProjects = useMemo(
    () => [...data.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
    [data.projects],
  );
  const activeProjects = data.projects.filter((project) => project.status !== 'Terminé').length;
  const completedRows = data.projects.reduce((total, project) => total + project.currentRow, 0);
  const exploredStitches = new Set(data.projects.map((project) => project.stitchId)).size;
  const featuredStitch = getStitch('point-de-riz');

  const stats = [
    { label: 'Projets en cours', value: activeProjects, detail: `${data.projects.length} patron${data.projects.length > 1 ? 's' : ''} au total`, icon: FolderHeart, tone: 'purple' },
    { label: 'Rangs validés', value: completedRows, detail: 'Chaque rang compte', icon: ListOrdered, tone: 'green' },
    { label: 'Patrons créés', value: data.projects.length, detail: 'Prêts à être repris', icon: Files, tone: 'orange' },
    { label: 'Points explorés', value: exploredStitches, detail: `${data.favoriteStitches.length} en favoris`, icon: Shapes, tone: 'blue' },
  ];

  return (
    <div className="dashboard-page">
      <PageHeader
        eyebrow="VOTRE ESPACE CRÉATIF"
        title="Quelle maille allons-nous créer ?"
        description="Retrouvez vos projets, imaginez un patron et laissez votre créativité prendre forme."
        actions={<button className="button button-primary" onClick={() => onNavigate('generator')}><Plus size={18} /> Nouveau patron</button>}
      />

      <section className="generator-hero">
        <div className="hero-copy">
          <span className="hero-kicker"><Sparkles size={15} /> VOTRE PROCHAIN PROJET COMMENCE ICI</span>
          <h2>D’une pelote à un patron<br />qui vous ressemble.</h2>
          <p>Choisissez un modèle, indiquez vos mesures : Maelia calcule les mailles, les rangs et la quantité de fil.</p>
          <div className="hero-form">
            <label>
              <span>Je souhaite créer</span>
              <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
            <button className="button button-light" onClick={() => onQuickGenerate(templateId)}>
              Générer mon patron <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="yarn-orbit orbit-one" />
          <div className="yarn-orbit orbit-two" />
          <div className="hero-swatch">
            <span>×</span><span>⋄</span><span>∪</span>
            <span>τ</span><span>✦</span><span>≈</span>
            <span>●</span><span>T</span><span>≋</span>
          </div>
          <div className="hero-hook" />
        </div>
      </section>

      <section className="stats-grid" aria-label="Votre activité">
        {stats.map(({ label, value, detail, icon: Icon, tone }) => (
          <article className="stat-card" key={label}>
            <div className={`stat-icon stat-${tone}`}><Icon size={21} strokeWidth={1.8} /></div>
            <div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>
          </article>
        ))}
      </section>

      <div className="dashboard-columns">
        <section className="dashboard-section recent-section">
          <div className="section-heading">
            <div><h2>Projets récents</h2><p>Reprenez exactement où vous vous étiez arrêté.</p></div>
            {data.projects.length > 0 && <button className="text-button" onClick={() => onNavigate('projects')}>Tout voir <ArrowRight size={15} /></button>}
          </div>
          {recentProjects.length ? (
            <div className="project-grid dashboard-projects">
              {recentProjects.map((project) => <ProjectCard key={project.id} project={project} onOpen={() => onOpenProject(project.id)} />)}
            </div>
          ) : (
            <EmptyState
              icon={FolderHeart}
              title="Votre prochaine création trouvera sa place ici"
              description="Générez votre premier patron personnalisé. Il sera sauvegardé automatiquement sur cet ordinateur."
              action={<button className="button button-secondary" onClick={() => onNavigate('generator')}><WandSparkles size={17} /> Créer mon premier patron</button>}
            />
          )}
        </section>

        <aside className="dashboard-aside">
          <section className="discovery-card">
            <span className="eyebrow">POINT À DÉCOUVRIR</span>
            <StitchSymbol symbol={featuredStitch.symbol} color={featuredStitch.color} abbreviation={featuredStitch.abbreviation} size="large" />
            <h3>{featuredStitch.name}</h3>
            <p>{featuredStitch.shortDescription}</p>
            <button className="text-button" onClick={() => onNavigate('library')}>Voir la fiche <ArrowRight size={15} /></button>
          </section>
          <section className="tip-card">
            <div className="tip-icon"><Lightbulb size={20} /></div>
            <div><h3>Le conseil Maelia</h3><p>Un échantillon de 12 × 12 cm évite bien des déconvenues. Mesurez-le après quelques rangs, pas après la première maille.</p></div>
          </section>
        </aside>
      </div>

      <section className="quick-actions" aria-label="Accès rapides">
        <button onClick={() => onNavigate('generator')}><span className="quick-icon quick-purple"><WandSparkles size={21} /></span><span><strong>Générer un patron</strong><small>Des calculs adaptés à votre fil</small></span><ArrowRight size={17} /></button>
        <button onClick={() => onNavigate('grid')}><span className="quick-icon quick-green"><Grid3X3 size={21} /></span><span><strong>Dessiner une grille</strong><small>Votre motif, maille par maille</small></span><ArrowRight size={17} /></button>
        <button onClick={() => onNavigate('library')}><span className="quick-icon quick-orange"><LibraryBig size={21} /></span><span><strong>Explorer les points</strong><small>13 fiches claires et illustrées</small></span><ArrowRight size={17} /></button>
      </section>
    </div>
  );
}
