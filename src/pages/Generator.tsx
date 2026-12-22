import { useMemo, useState } from 'react';
import {
  Check, ChevronLeft, ChevronRight, Circle, Grid3X3, HardDrive, Lightbulb, Ruler,
  SlidersHorizontal, WandSparkles,
} from 'lucide-react';
import type { GeneratorInput, YarnWeight } from '../types';
import { categories, getTemplate, templates } from '../data/templates';
import { getStitch, stitches } from '../data/stitches';
import { calculatePattern, createGeneratorInput, createProject } from '../lib/patternGenerator';
import { useApp } from '../lib/AppContext';
import { yarnWeightLabel } from '../lib/utils';
import { CategoryIcon, DifficultyBadge, PageHeader, StitchSymbol } from '../components/Common';

const stepLabels = ['Le modèle', 'Mesures & point', 'Fil & échantillon'];

export function Generator({ initialTemplateId, initialStitchId, onCreated, onCancel }: {
  initialTemplateId?: string;
  initialStitchId?: string;
  onCreated: (projectId: string) => void;
  onCancel: () => void;
}) {
  const { addProject, data, notify } = useApp();
  const [input, setInput] = useState<GeneratorInput>(() => createGeneratorInput(initialTemplateId, initialStitchId));
  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<(typeof categories)[number]>('Tous');
  const [showAdvanced, setShowAdvanced] = useState(!data.guidedMode);
  const [error, setError] = useState('');
  const template = getTemplate(input.templateId);
  const stitch = getStitch(input.stitchId);
  const circle = input.shape === 'circle';

  const preview = useMemo(() => {
    try {
      return calculatePattern(input);
    } catch {
      return null;
    }
  }, [input]);

  function update<K extends keyof GeneratorInput>(key: K, value: GeneratorInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
    setError('');
  }

  function selectTemplate(templateId: string) {
    setInput(createGeneratorInput(templateId, initialStitchId));
    setError('');
  }

  function validateStep(): boolean {
    if (step === 1 && !input.name.trim()) {
      setError('Donnez un nom à votre projet pour le retrouver facilement.');
      return false;
    }
    if (step === 2 && (input.width <= 0 || input.height <= 0)) {
      setError('Les dimensions doivent être supérieures à zéro.');
      return false;
    }
    if (step === 3 && (input.gaugeStitches <= 0 || input.gaugeRows <= 0 || input.hookSize <= 0 || input.skeinMeters <= 0)) {
      setError('Vérifiez l’échantillon, le crochet et la longueur d’une pelote : ces valeurs doivent être positives.');
      return false;
    }
    return true;
  }

  function submit() {
    if (!validateStep()) return;
    if (step < 3) {
      setStep((current) => current + 1);
      setError('');
      return;
    }
    try {
      const project = createProject(input);
      addProject(project);
      notify('Votre patron est créé et sauvegardé.');
      onCreated(project.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Le patron n’a pas pu être créé.');
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="CRÉATION GUIDÉE"
        title="Générateur de patron"
        description="Trois étapes pour transformer vos envies et vos mesures en un patron personnalisé."
      />

      <div className="generator-stepper" aria-label="Étapes de création">
        {stepLabels.map((label, index) => {
          const number = index + 1;
          return (
            <button key={label} className={`${step === number ? 'active' : ''} ${step > number ? 'done' : ''}`} onClick={() => { if (number < step) setStep(number); }} disabled={number > step}>
              <span>{step > number ? <Check size={15} /> : number}</span>
              <div><small>ÉTAPE {number}</small><strong>{label}</strong></div>
              {number < 3 && <ChevronRight className="step-arrow" size={17} />}
            </button>
          );
        })}
      </div>

      <form className="generator-layout" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate>
        <div className="generator-form-card">
          {step === 1 && (
            <section className="form-step">
              <div className="form-section-title"><span>1</span><div><h2>Que souhaitez-vous créer ?</h2><p>Partez d’une base, puis personnalisez chaque détail.</p></div></div>
              <label className="field field-full"><span>Nom de votre projet</span><input value={input.name} maxLength={80} onChange={(event) => update('name', event.target.value)} placeholder="Ex. Écharpe pour l’hiver" autoFocus /></label>
              <div className="category-chips template-categories">
                {categories.map((item) => <button type="button" key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}
              </div>
              <div className="template-grid">
                {templates.filter((item) => category === 'Tous' || item.category === category).map((item) => (
                  <button type="button" key={item.id} className={`template-card ${input.templateId === item.id ? 'selected' : ''}`} onClick={() => selectTemplate(item.id)}>
                    {input.templateId === item.id && <span className="template-check"><Check size={13} /></span>}
                    <span className="template-icon"><CategoryIcon category={item.category} size={25} /></span>
                    <span className="template-category">{item.category}</span>
                    <strong>{item.name}</strong>
                    <p>{item.description}</p>
                    <span className="template-meta">{item.width} × {item.height} cm</span>
                    <DifficultyBadge level={item.difficulty} />
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="form-step">
              <div className="form-section-title"><span>2</span><div><h2>Ajustez les mesures et la texture</h2><p>Choisissez une pièce à plat ou un tube en rond, puis personnalisez le point.</p></div></div>
              <div className="field field-full">
                <span>Format du patron visuel</span>
                <div className="shape-selector generator-shape-selector">
                  <button type="button" className={`shape-choice ${!circle ? 'active' : ''}`} onClick={() => update('shape', 'linear')} aria-pressed={!circle}>
                    <Grid3X3 size={22} /><span><strong>En ligne</strong><small>Une pièce à plat, rang par rang</small></span>
                  </button>
                  <button type="button" className={`shape-choice ${circle ? 'active' : ''}`} onClick={() => update('shape', 'circle')} aria-pressed={circle}>
                    <Circle size={22} /><span><strong>En cercle</strong><small>Un tube droit, tour par tour</small></span>
                  </button>
                </div>
                <p className="field-help">Le schéma avec symboles sera créé automatiquement. Les façonnages spécifiques restent indiqués séparément.</p>
              </div>
              <div className="field-row">
                <label className="field"><span>{circle ? 'Circonférence' : template.widthLabel} (cm)</span><div className="input-with-icon"><Ruler size={17} /><input type="number" min="1" step="1" value={input.width} onChange={(event) => update('width', Number(event.target.value))} /></div></label>
                <label className="field"><span>{template.heightLabel} (cm)</span><div className="input-with-icon"><Ruler size={17} /><input type="number" min="1" step="1" value={input.height} onChange={(event) => update('height', Number(event.target.value))} /></div></label>
              </div>
              <div className="field"><span>Point principal</span><p className="field-help">Le multiple de montage sera appliqué automatiquement.</p></div>
              <div className="stitch-option-grid">
                {stitches.map((item) => (
                  <button type="button" key={item.id} className={`stitch-option ${input.stitchId === item.id ? 'selected' : ''}`} onClick={() => update('stitchId', item.id)}>
                    <StitchSymbol symbol={item.symbol} color={item.color} size="small" />
                    <span><strong>{item.name}</strong><small>{item.abbreviation} · {item.category}</small></span>
                    {input.stitchId === item.id && <Check size={15} />}
                  </button>
                ))}
              </div>
              <div className="selected-stitch-note" style={{ borderColor: `${stitch.color}55` }}>
                <StitchSymbol symbol={stitch.symbol} color={stitch.color} abbreviation={stitch.abbreviation} />
                <div><strong>{stitch.name}</strong><p>{stitch.shortDescription}</p><small>Montage : multiple de {stitch.multiple}{stitch.offset ? ` + ${stitch.offset}` : ''} · {stitch.difficulty}</small></div>
              </div>
              <label className="field field-full"><span>Niveau du patron</span><select value={input.difficulty} onChange={(event) => update('difficulty', event.target.value as GeneratorInput['difficulty'])}><option>Débutant</option><option>Intermédiaire</option><option>Avancé</option></select></label>
            </section>
          )}

          {step === 3 && (
            <section className="form-step">
              <div className="form-section-title"><span>3</span><div><h2>Parlez-nous de votre fil</h2><p>L’échantillon rend les calculs réellement adaptés à votre façon de crocheter.</p></div></div>
              {data.guidedMode && <div className="guide-callout"><Lightbulb size={20} /><div><strong>Commencez par l’échantillon</strong><p>Crochetez un carré de 12 × 12 cm avec le point choisi. Comptez les mailles et les rangs au centre, sur 10 cm.</p></div></div>}
              <div className="field-row">
                <label className="field"><span>Mailles pour 10 cm</span><input type="number" min="1" step="0.5" value={input.gaugeStitches} onChange={(event) => update('gaugeStitches', Number(event.target.value))} /></label>
                <label className="field"><span>Rangs pour 10 cm</span><input type="number" min="1" step="0.5" value={input.gaugeRows} onChange={(event) => update('gaugeRows', Number(event.target.value))} /></label>
              </div>
              <div className="field-row">
                <label className="field"><span>Crochet (mm)</span><input type="number" min="0.5" step="0.5" value={input.hookSize} onChange={(event) => update('hookSize', Number(event.target.value))} /></label>
                <label className="field"><span>Épaisseur du fil</span><select value={input.yarnWeight} onChange={(event) => update('yarnWeight', event.target.value as YarnWeight)}><option value="fin">Fin · 1</option><option value="sport">Sport · 2</option><option value="dk">DK · 3</option><option value="worsted">Worsted · 4</option><option value="gros">Gros · 5</option></select></label>
              </div>
              <div className="field-row">
                <label className="field"><span>Couleur souhaitée</span><div className="color-input"><input type="color" value={input.yarnColor} onChange={(event) => update('yarnColor', event.target.value)} /><span>{input.yarnColor.toUpperCase()}</span></div></label>
                <label className="field"><span>Longueur d’une pelote (m)</span><input type="number" min="1" step="10" value={input.skeinMeters} onChange={(event) => update('skeinMeters', Number(event.target.value))} /></label>
              </div>

              <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced(!showAdvanced)} aria-expanded={showAdvanced}><SlidersHorizontal size={17} /> Réglages avancés <ChevronRight size={16} className={showAdvanced ? 'rotated' : ''} /></button>
              {showAdvanced && (
                <div className="advanced-panel">
                  <label className="field field-full"><span>Marge de fil supplémentaire <strong>{input.margin} %</strong></span><input type="range" min="0" max="50" step="5" value={input.margin} onChange={(event) => update('margin', Number(event.target.value))} /><span className="field-help">Prévoyez 15 à 20 % pour les finitions, les essais et les imprévus.</span></label>
                  <label className="checkbox-field"><input type="checkbox" checked={input.border} onChange={(event) => update('border', event.target.checked)} /><span>Inclure une bordure de finition</span></label>
                </div>
              )}
              <label className="field field-full"><span>Notes pour ce projet <small>(facultatif)</small></span><textarea value={input.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Marque du fil, couleurs, modifications prévues…" rows={3} /></label>
            </section>
          )}

          {error && <div className="form-error" role="alert">{error}</div>}
          <footer className="generator-form-footer">
            <button type="button" className="button button-ghost" onClick={step === 1 ? onCancel : () => { setStep((current) => current - 1); setError(''); }}><ChevronLeft size={17} /> {step === 1 ? 'Annuler' : 'Précédent'}</button>
            <button type="submit" className="button button-primary">{step < 3 ? <>Continuer <ChevronRight size={17} /></> : <><WandSparkles size={18} /> Générer mon patron</>}</button>
          </footer>
        </div>

        <aside className="pattern-preview-card">
          <span className="eyebrow">APERÇU EN DIRECT</span>
          <div className="preview-project-title"><span style={{ background: `${input.yarnColor}22`, color: input.yarnColor }}><CategoryIcon category={template.category} /></span><div><strong>{input.name || 'Votre projet'}</strong><small>{template.name} · {stitch.name}</small></div></div>
          {preview ? (
            <>
              <div className="preview-metrics"><div><strong>{preview.stitchCount}</strong><span>mailles utiles</span></div><div><strong>{preview.rowCount}</strong><span>{circle ? 'tours estimés' : 'rangs estimés'}</span></div></div>
              <dl className="preview-details"><div><dt>Montage initial</dt><dd>{preview.startingChain} ml</dd></div><div><dt>Dimensions visées</dt><dd>{input.width} × {input.height} cm</dd></div><div><dt>Crochet</dt><dd>{input.hookSize} mm</dd></div><div><dt>Fil</dt><dd>{yarnWeightLabel(input.yarnWeight)}</dd></div><div className="preview-yarn"><dt>Fil estimé<small>marge de {preview.margin} % comprise</small></dt><dd>{preview.yarnMeters} m<small>≈ {preview.skeinCount} pelote{preview.skeinCount > 1 ? 's' : ''}</small></dd></div></dl>
              <div className="preview-visual-note">{circle ? <Circle size={16} /> : <Grid3X3 size={16} />}<span>Schéma visuel <strong>{circle ? 'en cercle' : 'en ligne'}</strong> inclus au patron et au PDF.</span></div>
            </>
          ) : <div className="preview-invalid">Complétez les valeurs positives pour voir les calculs.</div>}
          <div className="preview-disclaimer"><Lightbulb size={16} /><p>Estimation indicative : la tension, le point et les finitions peuvent modifier la quantité nécessaire.</p></div>
          <div className="preview-local"><HardDrive size={15} /> Enregistré uniquement sur cet appareil</div>
        </aside>
      </form>
    </div>
  );
}
