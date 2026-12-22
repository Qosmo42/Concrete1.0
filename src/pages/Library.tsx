import { useMemo, useState } from 'react';
import {
  ArrowRight, BookOpen, Check, Heart, Lightbulb, Search, SearchX, Sparkles,
} from 'lucide-react';
import type { Difficulty, Stitch } from '../types';
import { stitchCategories, stitches } from '../data/stitches';
import { useApp } from '../lib/AppContext';
import { DifficultyBadge, EmptyState, PageHeader, StitchSymbol } from '../components/Common';
import { Modal } from '../components/Modal';

export function Library({ onUseStitch }: { onUseStitch: (stitchId: string) => void }) {
  const { data, toggleFavorite } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Tous');
  const [difficulty, setDifficulty] = useState<'Tous' | Difficulty>('Tous');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selected, setSelected] = useState<Stitch | null>(null);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('fr');
    return stitches.filter((stitch) => {
      const matchesQuery = !normalizedQuery || `${stitch.name} ${stitch.abbreviation} ${stitch.shortDescription}`.toLocaleLowerCase('fr').includes(normalizedQuery);
      return matchesQuery
        && (category === 'Tous' || stitch.category === category)
        && (difficulty === 'Tous' || stitch.difficulty === difficulty)
        && (!favoritesOnly || data.favoriteStitches.includes(stitch.id));
    });
  }, [query, category, difficulty, favoritesOnly, data.favoriteStitches]);

  return (
    <div>
      <PageHeader
        eyebrow="APPRENDRE & EXPLORER"
        title="Bibliothèque de points"
        description="Des fiches claires, des symboles repérables et des conseils pour oser de nouvelles textures."
        actions={<div className="library-count"><BookOpen size={18} /><strong>{stitches.length}</strong><span>points documentés</span></div>}
      />

      <section className="library-banner">
        <div><span className="hero-kicker"><Sparkles size={14} /> UNE MAILLE, MILLE POSSIBILITÉS</span><h2>Trouvez le point qui donnera du caractère à votre projet.</h2></div>
        <div className="library-symbols" aria-hidden="true">{stitches.slice(0, 7).map((stitch) => <span key={stitch.id} style={{ color: stitch.color }}>{stitch.symbol}</span>)}</div>
      </section>

      <div className="toolbar library-toolbar">
        <label className="search-field">
          <Search size={18} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un point, une abréviation…" aria-label="Rechercher un point" />
        </label>
        <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as 'Tous' | Difficulty)} aria-label="Filtrer par difficulté">
          <option>Tous</option><option>Débutant</option><option>Intermédiaire</option><option>Avancé</option>
        </select>
        <button className={`favorite-filter ${favoritesOnly ? 'active' : ''}`} onClick={() => setFavoritesOnly(!favoritesOnly)} aria-pressed={favoritesOnly}>
          <Heart size={17} fill={favoritesOnly ? 'currentColor' : 'none'} /> Favoris <span>{data.favoriteStitches.length}</span>
        </button>
      </div>
      <div className="category-chips" aria-label="Catégories de points">
        {stitchCategories.map((item) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}
      </div>

      <div className="results-line"><strong>{filtered.length}</strong> point{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}</div>
      {filtered.length ? (
        <div className="stitch-grid">
          {filtered.map((stitch) => {
            const favorite = data.favoriteStitches.includes(stitch.id);
            return (
              <article className="stitch-card" key={stitch.id}>
                <button className="stitch-favorite icon-button" onClick={() => toggleFavorite(stitch.id)} aria-label={`${favorite ? 'Retirer' : 'Ajouter'} ${stitch.name} ${favorite ? 'des' : 'aux'} favoris`} aria-pressed={favorite}>
                  <Heart size={18} fill={favorite ? 'currentColor' : 'none'} />
                </button>
                <button className="stitch-card-main" onClick={() => setSelected(stitch)}>
                  <div className="stitch-card-top"><StitchSymbol symbol={stitch.symbol} color={stitch.color} abbreviation={stitch.abbreviation} size="large" /><span className="stitch-category">{stitch.category}</span></div>
                  <h3>{stitch.name}</h3>
                  <p>{stitch.shortDescription}</p>
                  <div className="stitch-card-footer"><DifficultyBadge level={stitch.difficulty} /><span>Voir la fiche <ArrowRight size={14} /></span></div>
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={SearchX} title="Aucun point trouvé" description="Modifiez votre recherche ou explorez une autre catégorie." action={<button className="button button-secondary" onClick={() => { setQuery(''); setCategory('Tous'); setDifficulty('Tous'); setFavoritesOnly(false); }}>Tout afficher</button>} />
      )}

      {selected && (
        <Modal title="Fiche du point" onClose={() => setSelected(null)} className="stitch-modal">
          <div className="stitch-detail-hero" style={{ background: `${selected.color}18` }}>
            <StitchSymbol symbol={selected.symbol} color={selected.color} abbreviation={selected.abbreviation} size="large" />
            <div><span className="eyebrow">{selected.category}</span><h3>{selected.name}</h3><p>{selected.shortDescription}</p></div>
            <button className={`icon-button detail-favorite ${data.favoriteStitches.includes(selected.id) ? 'is-favorite' : ''}`} onClick={() => toggleFavorite(selected.id)} aria-label="Ajouter ou retirer des favoris">
              <Heart size={20} fill={data.favoriteStitches.includes(selected.id) ? 'currentColor' : 'none'} />
            </button>
          </div>
          <div className="stitch-detail-body">
            <div className="detail-badges"><DifficultyBadge level={selected.difficulty} /><span className="tech-badge">Multiple de {selected.multiple}{selected.offset ? ` + ${selected.offset}` : ''}</span></div>
            <p className="stitch-description">{selected.description}</p>
            <section className="detail-section"><h4>Réaliser le point</h4><ol className="instruction-list">{selected.steps.map((step) => <li key={step}><span>{selected.steps.indexOf(step) + 1}</span><p>{step}</p></li>)}</ol></section>
            <section className="detail-section repeat-box"><h4>Rangs répétés</h4>{selected.repeatRows.map((row) => <p key={row}>{row}</p>)}</section>
            <section className="detail-tips"><h4><Lightbulb size={17} /> Les conseils Maelia</h4><ul>{selected.tips.map((tip) => <li key={tip}><Check size={15} />{tip}</li>)}</ul></section>
          </div>
          <footer className="modal-footer"><button className="button button-secondary" onClick={() => setSelected(null)}>Fermer</button><button className="button button-primary" onClick={() => { onUseStitch(selected.id); setSelected(null); }}>Utiliser dans un patron <ArrowRight size={17} /></button></footer>
        </Modal>
      )}
    </div>
  );
}
