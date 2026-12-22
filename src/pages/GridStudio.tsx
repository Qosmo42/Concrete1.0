import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Circle, Download, Eraser, Grid3X3, PaintBucket, Pencil, Plus, Redo2,
  Trash2, Undo2,
} from 'lucide-react';
import type { GridCell, GridPattern, GridShape } from '../types';
import { getStitch, stitches } from '../data/stitches';
import { useApp } from '../lib/AppContext';
import { createId } from '../lib/utils';
import { downloadGridPdf } from '../lib/pdf';
import { getCircleMaxSize, getCircleRoundSize, getCircleTotalCells, isCircleGrid } from '../lib/circleGrid';
import { EmptyState, PageHeader, StitchSymbol } from '../components/Common';
import { CircleGrid } from '../components/CircleGrid';
import { Modal } from '../components/Modal';

type Tool = 'paint' | 'erase' | 'fill';
const colors = ['#9B6B9F', '#C47F72', '#D5A85C', '#6F9B8B', '#708FA3', '#B16F91', '#F2E8DC', '#302633'];

function floodFill(grid: GridPattern, x: number, y: number, replacement: GridCell): GridPattern {
  const startKey = `${x}-${y}`;
  const target = grid.cells[startKey];
  if (target?.color === replacement.color && target?.stitchId === replacement.stitchId) return grid;
  const cells = { ...grid.cells };
  const queue: Array<[number, number]> = [[x, y]];
  const visited = new Set<string>();
  const circle = isCircleGrid(grid);

  const matches = (cell: GridCell | undefined) => target
    ? cell?.color === target.color && cell?.stitchId === target.stitchId
    : !cell;

  while (queue.length) {
    let [column, row] = queue.pop()!;
    if (row < 0 || row >= grid.height) continue;
    const rowSize = circle ? getCircleRoundSize(grid, row) : grid.width;
    if (circle) column = ((column % rowSize) + rowSize) % rowSize;
    else if (column < 0 || column >= rowSize) continue;

    const key = `${column}-${row}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (!matches(cells[key])) continue;
    cells[key] = { ...replacement };

    if (circle) {
      queue.push([(column - 1 + rowSize) % rowSize, row], [(column + 1) % rowSize, row]);
      if (row > 0) {
        const previousSize = getCircleRoundSize(grid, row - 1);
        queue.push([Math.min(previousSize - 1, Math.floor((column * previousSize) / rowSize)), row - 1]);
      }
      if (row + 1 < grid.height) {
        const nextSize = getCircleRoundSize(grid, row + 1);
        queue.push([Math.min(nextSize - 1, Math.floor((column * nextSize) / rowSize)), row + 1]);
      }
    } else {
      queue.push([column - 1, row], [column + 1, row], [column, row - 1], [column, row + 1]);
    }
  }
  return { ...grid, cells };
}

export function GridStudio() {
  const { data, saveGrid, deleteGrid, notify } = useApp();
  const [selectedId, setSelectedId] = useState(data.grids[0]?.id ?? '');
  const activeGrid = data.grids.find((grid) => grid.id === selectedId) ?? data.grids[0];
  const gridRef = useRef<GridPattern | undefined>(activeGrid);
  gridRef.current = activeGrid;
  const past = useRef<GridPattern[]>([]);
  const future = useRef<GridPattern[]>([]);
  const drawing = useRef(false);
  const [tool, setTool] = useState<Tool>('paint');
  const [color, setColor] = useState(colors[0]);
  const [stitchId, setStitchId] = useState('maille-serree');
  const [cellSize, setCellSize] = useState(26);
  const [showSymbols, setShowSymbols] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'clear' | 'delete' | null>(null);
  const [exporting, setExporting] = useState(false);
  const activeId = activeGrid?.id;

  useEffect(() => {
    past.current = [];
    future.current = [];
  }, [activeId]);

  useEffect(() => {
    const stopDrawing = () => { drawing.current = false; };
    window.addEventListener('pointerup', stopDrawing);
    return () => window.removeEventListener('pointerup', stopDrawing);
  }, []);

  const legend = useMemo(() => {
    if (!activeGrid) return [];
    const groups = new Map<string, { cell: GridCell; count: number }>();
    Object.values(activeGrid.cells).forEach((cell) => {
      const key = `${cell.color}-${cell.stitchId}`;
      const group = groups.get(key);
      groups.set(key, { cell, count: (group?.count ?? 0) + 1 });
    });
    return [...groups.values()].sort((a, b) => b.count - a.count);
  }, [activeGrid]);

  function commit(mutator: (grid: GridPattern) => GridPattern, recordHistory = true) {
    const current = gridRef.current;
    if (!current) return;
    if (recordHistory) {
      past.current = [...past.current.slice(-49), current];
    }
    future.current = [];
    const next = { ...mutator(current), updatedAt: new Date().toISOString() };
    gridRef.current = next;
    saveGrid(next);
  }

  function applyCell(x: number, y: number, recordHistory: boolean) {
    const key = `${x}-${y}`;
    if (tool === 'fill') {
      commit((grid) => floodFill(grid, x, y, { color, stitchId }), recordHistory);
      return;
    }
    commit((grid) => {
      const cells = { ...grid.cells };
      if (tool === 'erase') delete cells[key];
      else cells[key] = { color, stitchId };
      return { ...grid, cells };
    }, recordHistory);
  }

  function eraseCell(x: number, y: number) {
    commit((grid) => {
      const cells = { ...grid.cells };
      delete cells[`${x}-${y}`];
      return { ...grid, cells };
    });
  }

  function undo() {
    const current = gridRef.current;
    const previous = past.current.pop();
    if (!current || !previous) return;
    future.current.push(current);
    gridRef.current = previous;
    saveGrid(previous);
  }

  function redo() {
    const current = gridRef.current;
    const next = future.current.pop();
    if (!current || !next) return;
    past.current.push(current);
    gridRef.current = next;
    saveGrid(next);
  }

  async function exportGrid() {
    if (!activeGrid) return;
    setExporting(true);
    try {
      const saved = await downloadGridPdf(activeGrid);
      notify(saved ? 'La grille PDF est enregistrée.' : 'Export annulé.');
    } catch {
      notify('La grille n’a pas pu être exportée.');
    } finally {
      setExporting(false);
    }
  }

  const circle = activeGrid ? isCircleGrid(activeGrid) : false;

  return (
    <div>
      <PageHeader
        eyebrow="VOTRE MOTIF, MAILLE PAR MAILLE"
        title="Éditeur de grille"
        description="Composez un motif en ligne ou en cercle, testez vos couleurs et gardez une légende toujours à jour."
        actions={<button className="button button-primary" onClick={() => setNewOpen(true)}><Plus size={18} /> Nouvelle grille</button>}
      />

      {!activeGrid ? (
        <EmptyState icon={Grid3X3} title="Donnez vie à votre premier motif" description="Créez une grille, choisissez un point et une couleur, puis dessinez directement dans les cases. Tout est sauvegardé automatiquement." action={<button className="button button-primary" onClick={() => setNewOpen(true)}><Plus size={17} /> Créer une grille</button>} />
      ) : (
        <>
          <div className="grid-document-bar">
            <label><span>Grille active</span><select value={activeGrid.id} onChange={(event) => setSelectedId(event.target.value)}>{data.grids.map((grid) => <option key={grid.id} value={grid.id}>{grid.name}</option>)}</select></label>
            <div className="history-actions"><button className="button button-secondary" onClick={undo} disabled={!past.current.length}><Undo2 size={16} /> Annuler</button><button className="button button-secondary" onClick={redo} disabled={!future.current.length}><Redo2 size={16} /> Rétablir</button></div>
          </div>

          <div className="grid-studio-layout">
            <aside className="grid-tools-panel">
              <section><h3>Outil</h3><div className="tool-buttons">
                <button className={tool === 'paint' ? 'active' : ''} onClick={() => setTool('paint')}><Pencil size={18} /><span>Crayon</span></button>
                <button className={tool === 'erase' ? 'active' : ''} onClick={() => setTool('erase')}><Eraser size={18} /><span>Gomme</span></button>
                <button className={tool === 'fill' ? 'active' : ''} onClick={() => setTool('fill')}><PaintBucket size={18} /><span>Remplir</span></button>
              </div></section>
              <section><h3>Couleur</h3><div className="color-palette">{colors.map((item) => <button key={item} className={color === item ? 'active' : ''} style={{ background: item }} onClick={() => { setColor(item); if (tool === 'erase') setTool('paint'); }} aria-label={`Choisir la couleur ${item}`} aria-pressed={color === item} />)}<label className="custom-color" title="Couleur personnalisée"><Plus size={16} /><input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Couleur personnalisée" /></label></div></section>
              <section><h3>Point à dessiner</h3><div className="grid-stitch-list">{stitches.map((stitch) => <button key={stitch.id} className={stitchId === stitch.id ? 'active' : ''} onClick={() => { setStitchId(stitch.id); if (tool === 'erase') setTool('paint'); }}><StitchSymbol symbol={stitch.symbol} color={stitch.color} size="small" /><span>{stitch.name}<small>{stitch.abbreviation}</small></span></button>)}</div></section>
              <section className="grid-display-options"><h3>Affichage</h3><label className="checkbox-field"><input type="checkbox" checked={showSymbols} onChange={(event) => setShowSymbols(event.target.checked)} /><span>Afficher les symboles</span></label><label className="field"><span>Taille des cases · {cellSize} px</span><input type="range" min="16" max="42" step="2" value={cellSize} onChange={(event) => setCellSize(Number(event.target.value))} /></label></section>
            </aside>

            <section className="grid-canvas-card">
              <header><div><input className="grid-name-input" value={activeGrid.name} maxLength={70} onChange={(event) => commit((grid) => ({ ...grid, name: event.target.value }), false)} aria-label="Nom de la grille" /><span>{circle ? `${activeGrid.height} tours · ${getCircleMaxSize(activeGrid)} mailles max` : `${activeGrid.width} colonnes × ${activeGrid.height} rangs`}</span></div><span className="autosave-label"><span /> Enregistré</span></header>
              <div className="grid-canvas-scroll">
                {circle ? (
                  <CircleGrid
                    grid={activeGrid}
                    cellSize={cellSize}
                    showSymbols={showSymbols}
                    onCellDown={(stitch, round) => {
                      drawing.current = true;
                      applyCell(stitch, round, true);
                    }}
                    onCellEnter={(stitch, round) => {
                      if (drawing.current && tool !== 'fill') applyCell(stitch, round, false);
                    }}
                    onCellContextMenu={(stitch, round) => eraseCell(stitch, round)}
                  />
                ) : (
                <div className="crochet-grid" role="grid" aria-label={`Grille ${activeGrid.name}. Cliquez ou glissez pour dessiner.`} style={{ gridTemplateColumns: `repeat(${activeGrid.width}, ${cellSize}px)` }} onContextMenu={(event) => event.preventDefault()}>
                  {Array.from({ length: activeGrid.width * activeGrid.height }, (_, index) => {
                    const x = index % activeGrid.width;
                    const y = Math.floor(index / activeGrid.width);
                    const key = `${x}-${y}`;
                    const cell = activeGrid.cells[key];
                    const stitch = cell ? getStitch(cell.stitchId) : null;
                    return (
                      <button
                        type="button"
                        role="gridcell"
                        tabIndex={-1}
                        key={key}
                        className={`grid-cell ${cell ? 'filled' : ''}`}
                        style={cell ? { background: cell.color } : undefined}
                        title={stitch ? `${stitch.name} · colonne ${x + 1}, rang ${y + 1}` : `Case vide · colonne ${x + 1}, rang ${y + 1}`}
                        aria-label={stitch ? `${stitch.name}, colonne ${x + 1}, rang ${y + 1}` : `Case vide, colonne ${x + 1}, rang ${y + 1}`}
                        onPointerDown={(event) => {
                          if (event.button !== 0) return;
                          event.preventDefault();
                          drawing.current = true;
                          applyCell(x, y, true);
                        }}
                        onPointerEnter={() => { if (drawing.current && tool !== 'fill') applyCell(x, y, false); }}
                        onContextMenu={(event) => { event.preventDefault(); eraseCell(x, y); }}
                      >{cell && showSymbols && <span style={{ color: cell.color === '#302633' ? '#fff' : '#302633' }}>{stitch?.symbol}</span>}</button>
                    );
                  })}
                </div>
                )}
              </div>
              <footer><span>Clic glissé : dessiner</span><span>Clic droit : effacer</span><span>{circle ? 'Les tours se lisent du centre vers l’extérieur.' : 'Les grilles de crochet se lisent généralement de bas en haut.'}</span></footer>
            </section>

            <aside className="grid-summary-panel">
              <section><h3>Résumé</h3><dl className="grid-summary-list"><div><dt>Dimensions</dt><dd>{circle ? `${activeGrid.height} tours · ${getCircleMaxSize(activeGrid)} max` : `${activeGrid.width} × ${activeGrid.height}`}</dd></div><div><dt>Cases remplies</dt><dd>{Object.keys(activeGrid.cells).length}</dd></div><div><dt>Combinaisons</dt><dd>{legend.length}</dd></div></dl></section>
              <section className="grid-legend"><h3>Légende</h3>{legend.length ? legend.slice(0, 10).map(({ cell, count }) => { const stitch = getStitch(cell.stitchId); return <div key={`${cell.color}-${cell.stitchId}`}><span className="legend-swatch" style={{ background: cell.color }}>{showSymbols && stitch.symbol}</span><span><strong>{stitch.name}</strong><small>{stitch.abbreviation} · {count} case{count > 1 ? 's' : ''}</small></span></div>; }) : <p className="muted-copy">Votre légende apparaîtra avec les premières mailles.</p>}</section>
              <section className="grid-actions"><button className="button button-primary button-full" onClick={exportGrid} disabled={exporting}><Download size={16} /> {exporting ? 'Export…' : 'Exporter la grille'}</button><button className="button button-secondary button-full" onClick={() => setConfirmAction('clear')}><Eraser size={16} /> Tout effacer</button><button className="button button-danger-ghost button-full" onClick={() => setConfirmAction('delete')}><Trash2 size={16} /> Supprimer la grille</button></section>
            </aside>
          </div>
        </>
      )}

      {newOpen && <NewGridModal onClose={() => setNewOpen(false)} onCreate={(grid) => { saveGrid(grid); setSelectedId(grid.id); setNewOpen(false); notify('Votre grille est prête à dessiner.'); }} />}
      {confirmAction && activeGrid && <Modal title={confirmAction === 'clear' ? 'Effacer toute la grille ?' : 'Supprimer cette grille ?'} onClose={() => setConfirmAction(null)} className="confirm-modal"><div className="confirm-content"><span className="warning-icon">{confirmAction === 'clear' ? <Eraser size={24} /> : <Trash2 size={24} />}</span><p>{confirmAction === 'clear' ? 'Toutes les mailles seront retirées. Vous pourrez annuler cette action avec le bouton Annuler.' : `« ${activeGrid.name} » sera définitivement supprimée de cet ordinateur.`}</p></div><footer className="modal-footer"><button className="button button-secondary" onClick={() => setConfirmAction(null)}>Annuler</button><button className="button button-danger" onClick={() => { if (confirmAction === 'clear') commit((grid) => ({ ...grid, cells: {} })); else { deleteGrid(activeGrid.id); setSelectedId(''); notify('Grille supprimée.'); } setConfirmAction(null); }}>{confirmAction === 'clear' ? 'Tout effacer' : 'Supprimer'}</button></footer></Modal>}
    </div>
  );
}

function NewGridModal({ onClose, onCreate }: { onClose: () => void; onCreate: (grid: GridPattern) => void }) {
  const [name, setName] = useState('Mon nouveau motif');
  const [shape, setShape] = useState<GridShape>('linear');
  const [width, setWidth] = useState(24);
  const [height, setHeight] = useState(24);
  const [circleBase, setCircleBase] = useState(6);
  const [circleIncrease, setCircleIncrease] = useState(6);
  const [error, setError] = useState('');
  const circle = shape === 'circle';
  const circleSettings = { height, circleBase, circleIncrease };
  const circleMax = getCircleMaxSize(circleSettings);
  const circleTotal = getCircleTotalCells(circleSettings);

  function selectShape(next: GridShape) {
    setShape(next);
    setHeight(next === 'circle' ? 8 : 24);
    setError('');
  }

  function submit() {
    if (!name.trim()) {
      setError('Donnez un nom à votre grille.');
      return;
    }
    if (!circle && (!Number.isInteger(width) || !Number.isInteger(height) || width < 4 || width > 50 || height < 4 || height > 70)) {
      setError('Choisissez 4 à 50 colonnes et 4 à 70 rangs.');
      return;
    }
    if (circle && (!Number.isInteger(circleBase) || !Number.isInteger(circleIncrease) || !Number.isInteger(height)
      || circleBase < 3 || circleBase > 48 || circleIncrease < 0 || circleIncrease > 48 || height < 2 || height > 40)) {
      setError('Choisissez 3 à 48 mailles initiales, 0 à 48 augmentations et 2 à 40 tours.');
      return;
    }
    if (circle && (circleMax > 240 || circleTotal > 2000)) {
      setError('Ce cercle est trop grand. Réduisez les tours ou les augmentations (240 mailles et 2 000 cases maximum).');
      return;
    }

    const now = new Date().toISOString();
    onCreate({
      id: createId('grille'),
      name: name.trim(),
      width: circle ? circleMax : width,
      height,
      cells: {},
      createdAt: now,
      updatedAt: now,
      shape,
      circleBase: circle ? circleBase : undefined,
      circleIncrease: circle ? circleIncrease : undefined,
    });
  }

  return (
    <Modal title="Créer une nouvelle grille" onClose={onClose} className="new-grid-modal">
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div className="modal-form-body">
          <label className="field field-full"><span>Nom du motif</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={70} autoFocus /></label>
          <div className="field field-full">
            <span>Format de la grille</span>
            <div className="shape-selector">
              <button type="button" className={`shape-choice ${!circle ? 'active' : ''}`} onClick={() => selectShape('linear')} aria-pressed={!circle}>
                <Grid3X3 size={22} /><span><strong>En ligne</strong><small>Rangs et colonnes classiques</small></span>
              </button>
              <button type="button" className={`shape-choice ${circle ? 'active' : ''}`} onClick={() => selectShape('circle')} aria-pressed={circle}>
                <Circle size={22} /><span><strong>En cercle</strong><small>Tours concentriques</small></span>
              </button>
            </div>
          </div>

          {!circle ? (
            <div className="field-row">
              <label className="field"><span>Colonnes <small>(4 à 50)</small></span><input type="number" min="4" max="50" value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label>
              <label className="field"><span>Rangs <small>(4 à 70)</small></span><input type="number" min="4" max="70" value={height} onChange={(event) => setHeight(Number(event.target.value))} /></label>
            </div>
          ) : (
            <>
              <div className="field-row">
                <label className="field"><span>Mailles au premier tour</span><input type="number" min="3" max="48" value={circleBase} onChange={(event) => setCircleBase(Number(event.target.value))} /></label>
                <label className="field"><span>Augmentations par tour</span><input type="number" min="0" max="48" value={circleIncrease} onChange={(event) => setCircleIncrease(Number(event.target.value))} /></label>
              </div>
              <label className="field field-full"><span>Nombre de tours <small>(2 à 40)</small></span><input type="number" min="2" max="40" value={height} onChange={(event) => setHeight(Number(event.target.value))} /></label>
              <p className="field-help">Exemple : 6 mailles puis +6 par tour donne 6, 12, 18, 24… Mettez 0 augmentation pour un tube.</p>
            </>
          )}

          <div className="new-grid-preview" style={{ '--preview-columns': Math.min(width, 12) } as CSSProperties}>
            {circle ? <Circle size={28} /> : <Grid3X3 size={28} />}
            <span>Aperçu de structure<br /><strong>{circle ? `${height} tours · ${circleMax} mailles max · ${circleTotal} cases` : `${width} × ${height} cases`}</strong></span>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
        </div>
        <footer className="modal-footer"><button type="button" className="button button-secondary" onClick={onClose}>Annuler</button><button type="submit" className="button button-primary"><Plus size={17} /> Créer la grille</button></footer>
      </form>
    </Modal>
  );
}
