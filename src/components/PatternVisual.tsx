import { Fragment, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Circle, Grid3X3 } from 'lucide-react';
import type { Project } from '../types';
import { getStitch } from '../data/stitches';
import { getPatternChartLegend, getPatternChartPage, getPatternChartPageCount, getPatternShape } from '../lib/patternChart';
import { CircleGrid } from './CircleGrid';

const noop = () => undefined;

function textColor(background: string): string {
  const hex = background.replace('#', '');
  if (hex.length !== 6) return '#302633';
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance < 0.48 ? '#ffffff' : '#302633';
}

export function PatternVisual({ project }: { project: Project }) {
  const { pattern } = project;
  const shape = getPatternShape(pattern);
  const circle = shape === 'circle';
  const [page, setPage] = useState(0);
  const pageCount = getPatternChartPageCount(pattern);
  const chartPage = useMemo(() => getPatternChartPage(pattern, page), [pattern, page]);
  const legend = useMemo(() => getPatternChartLegend(pattern), [pattern]);
  const safePage = chartPage.page;
  const { grid, startRow, endRow, startColumn, endColumn } = chartPage;

  useEffect(() => setPage(0), [project.id, shape]);
  useEffect(() => {
    if (page >= pageCount) setPage(pageCount - 1);
  }, [page, pageCount]);

  const pageLabel = circle
    ? `Tours ${startRow + 1}–${endRow} sur ${pattern.rowCount}`
    : `Rangs ${startRow + 1}–${endRow} · mailles ${startColumn + 1}–${endColumn} sur ${pattern.stitchCount}`;

  return (
    <section className="pattern-visual" aria-labelledby={`pattern-visual-title-${project.id}`}>
      <header className="pattern-visual-header">
        <div>
          <span className="eyebrow">SCHÉMA AUTOMATIQUE</span>
          <h3 id={`pattern-visual-title-${project.id}`}>Patron visuel</h3>
          <p>Les symboles reprennent le point choisi et votre couleur de fil.</p>
        </div>
        <span className="pattern-visual-format">{circle ? <Circle size={16} /> : <Grid3X3 size={16} />}{circle ? 'En cercle' : 'En ligne'}</span>
      </header>

      <div className="pattern-visual-toolbar">
        <span className="pattern-visual-page-label" aria-live="polite">{pageLabel}</span>
        <div className="pattern-visual-pagination">
          <button className="icon-button" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="Page de schéma précédente"><ChevronLeft size={18} /></button>
          <span>Page {safePage + 1} / {pageCount}</span>
          <button className="icon-button" onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1} aria-label="Page de schéma suivante"><ChevronRight size={18} /></button>
        </div>
      </div>

      {circle ? (
        <div className="pattern-visual-circle-scroll">
          <CircleGrid
            grid={grid}
            cellSize={26}
            showSymbols
            readOnly
            centerTitle={safePage > 0 ? `${startRow + 1}–${endRow}` : `${endRow} tours`}
            centerSubtitle={safePage > 0 ? `TOUR ${startRow + 1}` : 'CENTRE'}
            onCellDown={noop}
            onCellEnter={noop}
            onCellContextMenu={noop}
          />
        </div>
      ) : (
        <div className="pattern-visual-linear-scroll">
          <div
            className="pattern-visual-grid"
            role="grid"
            aria-label={`Schéma en ligne ${project.name}, ${pageLabel}. Les rangs se lisent de bas en haut.`}
            style={{ gridTemplateColumns: `34px repeat(${grid.width}, 24px)` } as CSSProperties}
          >
            <span className="pattern-visual-corner" aria-hidden="true" />
            {Array.from({ length: grid.width }, (_, column) => (
              <span className="pattern-visual-column-label" aria-hidden="true" key={`column-${column}`}>{startColumn + column + 1}</span>
            ))}
            {Array.from({ length: grid.height }, (_, displayRow) => {
              const localRow = grid.height - 1 - displayRow;
              const globalRow = startRow + localRow;
              return (
                <Fragment key={`row-${globalRow}`}>
                  <span className="pattern-visual-row-label" aria-hidden="true">{globalRow + 1}</span>
                  {Array.from({ length: grid.width }, (_, localColumn) => {
                    const globalColumn = startColumn + localColumn;
                    const cell = grid.cells[`${localColumn}-${localRow}`];
                    const stitch = cell ? getStitch(cell.stitchId) : null;
                    const label = `${stitch?.name ?? 'Espace'}, maille ${globalColumn + 1}, rang ${globalRow + 1}`;
                    return (
                      <div
                        role="gridcell"
                        aria-label={label}
                        title={label}
                        key={`${localColumn}-${localRow}`}
                        className={`pattern-visual-cell ${cell ? 'filled' : ''} ${project.currentRow === globalRow + 1 ? 'current-row' : ''}`}
                        style={cell ? { background: cell.color, color: textColor(cell.color) } : undefined}
                      >
                        {cell && <span aria-hidden="true">{stitch?.symbol}</span>}
                      </div>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </div>
      )}

      <div className="pattern-visual-legend" aria-label="Légende du schéma">
        {legend.map((stitch) => (
          <span className="pattern-visual-legend-item" key={stitch.id}>
            <span className="pattern-visual-legend-symbol" style={{ background: pattern.yarnColor, color: textColor(pattern.yarnColor) }} aria-hidden="true">{stitch.symbol}</span>
            <span>{stitch.name}<small>{stitch.abbreviation}</small></span>
          </span>
        ))}
      </div>
      <p className="pattern-visual-disclaimer">
        Schéma indicatif de la répétition du point{circle ? ' en tube droit' : ''}. Les augmentations, diminutions et façonnages spécifiques restent décrits dans les instructions.
        {!circle && ' Les rangs se lisent de bas en haut.'}
      </p>
    </section>
  );
}
