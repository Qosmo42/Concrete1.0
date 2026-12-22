import { useState } from 'react';
import type { CSSProperties } from 'react';
import {
  ArrowLeft, Check, Download, FileText, Minus, Plus, Ruler,
  Trash2, TriangleAlert,
} from 'lucide-react';
import type { ProjectStatus } from '../types';
import { useApp } from '../lib/AppContext';
import { getStitch } from '../data/stitches';
import { downloadPatternPdf } from '../lib/pdf';
import { clamp, formatDate, yarnWeightLabel } from '../lib/utils';
import { CategoryIcon, DifficultyBadge, EmptyState, ProgressBar, StitchSymbol } from '../components/Common';
import { Modal } from '../components/Modal';
import { PatternVisual } from '../components/PatternVisual';
import { getPatternShape } from '../lib/patternChart';

export function PatternDetail({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const { data, updateProject, deleteProject, notify } = useApp();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const project = data.projects.find((item) => item.id === projectId);

  if (!project) {
    return <EmptyState icon={FileText} title="Ce patron n’existe plus" description="Il a peut-être été supprimé. Retournez à vos projets pour en ouvrir un autre." action={<button className="button button-primary" onClick={onBack}>Retour aux projets</button>} />;
  }

  const stitch = getStitch(project.stitchId);
  const progress = project.totalRows ? Math.round((project.currentRow / project.totalRows) * 100) : 0;
  const circle = getPatternShape(project.pattern) === 'circle';
  const rowNoun = circle ? 'tour' : 'rang';
  const rowNounPlural = circle ? 'tours' : 'rangs';

  function setRow(value: number) {
    if (!project) return;
    const currentRow = clamp(Math.round(value), 0, project.totalRows);
    const status: ProjectStatus = currentRow === 0 ? 'À commencer' : currentRow >= project.totalRows ? 'Terminé' : 'En cours';
    updateProject(project.id, { currentRow, status });
    if (status === 'Terminé' && project.status !== 'Terminé') notify(`Bravo, tous les ${rowNounPlural} sont validés !`);
  }

  async function exportPdf() {
    if (!project) return;
    setExporting(true);
    try {
      const saved = await downloadPatternPdf(project);
      notify(saved ? 'Le PDF est prêt et enregistré.' : 'Export annulé.');
    } catch {
      notify('Le PDF n’a pas pu être enregistré. Vérifiez le dossier choisi.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="pattern-detail-page">
      <button className="back-button" onClick={onBack}><ArrowLeft size={17} /> Retour à mes projets</button>
      <header className="pattern-detail-header">
        <div><span className="eyebrow">{project.category} · CRÉÉ LE {formatDate(project.createdAt).toUpperCase()}</span><h1>{project.name}</h1><div className="detail-badges"><DifficultyBadge level={project.difficulty} /><span className="status-badge">{project.status}</span></div></div>
        <div className="page-actions"><button className="button button-danger-ghost" onClick={() => setDeleteOpen(true)}><Trash2 size={17} /> Supprimer</button><button className="button button-primary" onClick={exportPdf} disabled={exporting}><Download size={17} /> {exporting ? 'Export…' : 'Exporter en PDF'}</button></div>
      </header>

      <div className="pattern-detail-layout">
        <article className="pattern-document">
          <div className="pattern-document-hero" style={{ '--project-color': project.color } as CSSProperties}>
            <div className="document-project-icon"><CategoryIcon category={project.category} size={30} /></div>
            <div><span>PATRON PERSONNALISÉ</span><h2>{project.pattern.templateName} au {stitch.name.toLowerCase()}</h2><p>{project.pattern.width} × {project.pattern.height} cm · Crochet {project.hookSize} mm</p></div>
            <StitchSymbol symbol={stitch.symbol} color={stitch.color} abbreviation={stitch.abbreviation} size="large" />
          </div>
          <div className="document-metrics">
            <div><strong>{project.pattern.stitchCount}</strong><span>mailles utiles</span></div><div><strong>{project.pattern.startingChain}</strong><span>ml au montage</span></div><div><strong>{project.pattern.rowCount}</strong><span>{rowNounPlural}</span></div><div><strong>{project.pattern.yarnMeters} m</strong><span>fil estimés</span></div>
          </div>
          <div className="document-gauge"><Ruler size={19} /><div><strong>Votre échantillon de référence</strong><p>{project.pattern.gaugeStitches} mailles et {project.pattern.gaugeRows} rangs pour 10 × 10 cm · Fil {yarnWeightLabel(project.pattern.yarnWeight)}</p></div></div>
          <PatternVisual project={project} />
          <div className="document-steps">
            {project.pattern.steps.filter((step) => step.title !== 'Notes personnelles').map((step, index) => (
              <section key={step.title} className="document-step"><div className="document-step-number">{String(index + 1).padStart(2, '0')}</div><div><h3>{step.title}</h3>{step.lines.map((line) => <p key={line}>{line}</p>)}</div></section>
            ))}
            {project.notes.trim() && <section className="document-step"><div className="document-step-number"><Check size={17} /></div><div><h3>Notes du projet</h3><p>{project.notes}</p></div></section>}
          </div>
          <footer className="document-footer">Patron généré avec Maelia · Faites toujours un échantillon avant de commencer.</footer>
        </article>

        <aside className="project-tracker">
          <section className="tracker-card">
            <span className="eyebrow">SUIVI DE L’OUVRAGE</span><h2>Votre progression</h2>
            <div className="progress-ring" style={{ '--progress': `${progress * 3.6}deg`, '--ring-color': project.color } as CSSProperties}><div><strong>{progress}<small> %</small></strong><span>terminé</span></div></div>
            <div className="row-counter"><button className="icon-button" onClick={() => setRow(project.currentRow - 1)} disabled={project.currentRow === 0} aria-label={`Retirer un ${rowNoun}`}><Minus size={20} /></button><div><strong>{project.currentRow}</strong><span>sur {project.totalRows} {rowNounPlural}</span></div><button className="icon-button row-plus" onClick={() => setRow(project.currentRow + 1)} disabled={project.currentRow >= project.totalRows} aria-label={`Valider un ${rowNoun}`}><Plus size={22} /></button></div>
            <input className="row-range" type="range" min="0" max={project.totalRows} value={project.currentRow} onChange={(event) => setRow(Number(event.target.value))} aria-label={circle ? 'Tour actuel' : 'Rang actuel'} />
            <ProgressBar value={progress} color={project.color} />
            <button className="button button-primary button-full" onClick={() => setRow(project.currentRow + 1)} disabled={project.currentRow >= project.totalRows}><Plus size={17} /> Valider le {rowNoun} suivant</button>
            <label className="field"><span>Statut du projet</span><select value={project.status} onChange={(event) => updateProject(project.id, { status: event.target.value as ProjectStatus })}><option>À commencer</option><option>En cours</option><option>Terminé</option></select></label>
          </section>
          <section className="tracker-notes"><h3>Notes & ajustements</h3><textarea key={project.id} defaultValue={project.notes} rows={5} placeholder="Une modification, une couleur, une mesure…" onBlur={(event) => updateProject(project.id, { notes: event.target.value, pattern: { ...project.pattern, notes: event.target.value } })} /><small>Enregistré lorsque vous quittez le champ.</small></section>
          <section className="tracker-info"><h3>Informations</h3><dl><div><dt>Point</dt><dd>{stitch.name}</dd></div><div><dt>Fil estimé</dt><dd>{project.pattern.yarnMeters} m</dd></div><div><dt>Pelotes</dt><dd>≈ {project.pattern.skeinCount}</dd></div><div><dt>Dernière modification</dt><dd>{formatDate(project.updatedAt)}</dd></div></dl></section>
        </aside>
      </div>

      {deleteOpen && <Modal title="Supprimer ce projet ?" onClose={() => setDeleteOpen(false)} className="confirm-modal"><div className="confirm-content"><span className="warning-icon"><TriangleAlert size={25} /></span><p><strong>{project.name}</strong> et son suivi seront définitivement supprimés de cet ordinateur. Cette action est irréversible.</p></div><footer className="modal-footer"><button className="button button-secondary" onClick={() => setDeleteOpen(false)}>Conserver le projet</button><button className="button button-danger" onClick={() => { deleteProject(project.id); setDeleteOpen(false); notify('Projet supprimé.'); onBack(); }}><Trash2 size={16} /> Supprimer</button></footer></Modal>}
    </div>
  );
}
