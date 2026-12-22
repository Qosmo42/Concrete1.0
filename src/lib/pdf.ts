import { jsPDF } from 'jspdf';
import { getStitch } from '../data/stitches';
import type { GridPattern, Project } from '../types';
import { formatDate, safeFileName, yarnWeightLabel } from './utils';
import { getCircleRoundSize, isCircleGrid } from './circleGrid';
import { getPatternChartPage, getPatternChartPageCount, getPatternShape } from './patternChart';
import type { PatternChartPage, PatternChartPageOptions } from './patternChart';

const ink: [number, number, number] = [48, 38, 51];
const muted: [number, number, number] = [113, 103, 113];
const purple: [number, number, number] = [155, 107, 159];

function addHeader(doc: jsPDF, title: string, subtitle: string): void {
  doc.setFillColor(...ink);
  doc.rect(0, 0, 210, 42, 'F');
  doc.setFillColor(...purple);
  doc.circle(20, 21, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('maelia', 34, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('STUDIO DE CROCHET', 34, 26);
  doc.setTextColor(...ink);
  doc.setFontSize(17);
  doc.text(title, 18, 57);
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  doc.text(subtitle, 18, 64);
}

function addFooters(doc: jsPDF): void {
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(225, 218, 224);
    doc.line(18, 282, 192, 282);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text('Créé avec Maelia — vérification de l’échantillon recommandée', 18, 288);
    doc.text(`${page} / ${count}`, 192, 288, { align: 'right' });
  }
}

export function buildPatternPdf(project: Project): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pattern = project.pattern;
  addHeader(doc, project.name, `${pattern.templateName} · ${pattern.difficulty} · ${formatDate(project.createdAt)}`);

  doc.setFillColor(246, 242, 246);
  doc.roundedRect(18, 72, 174, 32, 3, 3, 'F');
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('En un coup d’œil', 24, 80);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${pattern.stitchCount} mailles utiles`, 24, 89);
  doc.text(`${pattern.rowCount} ${getPatternShape(pattern) === 'circle' ? 'tours' : 'rangs'}`, 70, 89);
  doc.text(`Crochet ${pattern.hookSize} mm`, 112, 89);
  doc.text(`${pattern.yarnMeters} m de fil · ${pattern.skeinCount} pelote(s)`, 24, 98);
  doc.text(`${pattern.width} × ${pattern.height} cm`, 130, 98);

  let y = 116;
  const ensureSpace = (needed: number) => {
    if (y + needed > 274) {
      doc.addPage();
      y = 22;
    }
  };

  addPatternVisualPdf(doc, project);
  doc.addPage();
  y = 22;

  pattern.steps.forEach((step, index) => {
    const content = step.lines.flatMap((line) => doc.splitTextToSize(line, 164) as string[]);
    ensureSpace(12 + content.length * 5);
    doc.setFillColor(...purple);
    doc.circle(22, y - 1.5, 3.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(String(index + 1), 22, y + 0.2, { align: 'center' });
    doc.setTextColor(...ink);
    doc.setFontSize(12);
    doc.text(step.title, 30, y);
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    step.lines.forEach((line) => {
      const lines = doc.splitTextToSize(line, 164) as string[];
      lines.forEach((textLine) => {
        ensureSpace(6);
        doc.setTextColor(...muted);
        doc.text('•', 31, y);
        doc.setTextColor(...ink);
        doc.text(textLine, 36, y);
        y += 5;
      });
      y += 1.5;
    });
    y += 6;
  });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  ensureSpace(18);
  doc.text(`Point : ${pattern.stitchName} · Fil : ${yarnWeightLabel(pattern.yarnWeight)} · Échantillon : ${pattern.gaugeStitches} mailles et ${pattern.gaugeRows} rangs / 10 cm`, 18, y, { maxWidth: 174 });
  addFooters(doc);
  return doc;
}

function addGridLegend(doc: jsPDF, grid: GridPattern, legendY: number): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ink);
  doc.text('Légende', 18, legendY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  const used = Object.values(grid.cells);
  const unique = [...new Map(used.map((cell) => [`${cell.color}-${cell.stitchId}`, cell])).values()];
  const legend = unique.length
    ? unique.map((cell) => `${getStitch(cell.stitchId).name} (${getStitch(cell.stitchId).abbreviation}) · ${cell.color}`).join(' · ')
    : 'Grille vide';
  doc.text(doc.splitTextToSize(legend, 174) as string[], 18, legendY + 6);
  doc.text('Les couleurs à l’écran peuvent différer légèrement du fil réel.', 18, legendY + 16);
}

function circlePoint(centerX: number, centerY: number, radius: number, angle: number) {
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

function drawCircleGrid(doc: jsPDF, grid: GridPattern, centerLabel = 'CENTRE'): void {
  const centerX = 105;
  const centerY = 145;
  const firstRadius = 8;
  const maxRadius = 72;
  const ringStep = (maxRadius - firstRadius) / grid.height;
  const fullTurn = Math.PI * 2;
  doc.setLineWidth(0.15);

  for (let round = 0; round < grid.height; round += 1) {
    const count = getCircleRoundSize(grid, round);
    const inner = firstRadius + round * ringStep + 0.3;
    const outer = firstRadius + (round + 1) * ringStep - 0.3;
    const angleStep = fullTurn / count;
    const angleGap = Math.min(0.035, angleStep * 0.1);

    for (let stitch = 0; stitch < count; stitch += 1) {
      const start = -Math.PI / 2 + stitch * angleStep + angleGap / 2;
      const end = -Math.PI / 2 + (stitch + 1) * angleStep - angleGap / 2;
      const cell = grid.cells[`${stitch}-${round}`];
      const outerStart = circlePoint(centerX, centerY, outer, start);
      const outerEnd = circlePoint(centerX, centerY, outer, end);
      const innerEnd = circlePoint(centerX, centerY, inner, end);
      const innerStart = circlePoint(centerX, centerY, inner, start);

      if (cell) {
        doc.setFillColor(cell.color);
        doc.triangle(outerStart.x, outerStart.y, outerEnd.x, outerEnd.y, innerEnd.x, innerEnd.y, 'F');
        doc.triangle(outerStart.x, outerStart.y, innerEnd.x, innerEnd.y, innerStart.x, innerStart.y, 'F');
        if (ringStep >= 4 && count <= 48) {
          const middle = (start + end) / 2;
          const label = circlePoint(centerX, centerY, (inner + outer) / 2, middle);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(Math.max(4, Math.min(6, ringStep * 0.55)));
          if (cell.color === '#302633') doc.setTextColor(255, 255, 255);
          else doc.setTextColor(...ink);
          doc.text(getStitch(cell.stitchId).abbreviation.slice(0, 2), label.x, label.y + 1, { align: 'center' });
        }
      }

      doc.setDrawColor(211, 202, 211);
      doc.line(innerStart.x, innerStart.y, outerStart.x, outerStart.y);
    }
    doc.setDrawColor(211, 202, 211);
    doc.circle(centerX, centerY, outer, 'S');
  }

  doc.setFillColor(255, 255, 255);
  doc.circle(centerX, centerY, firstRadius, 'F');
  doc.setDrawColor(211, 202, 211);
  doc.circle(centerX, centerY, firstRadius, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(...muted);
  doc.text(centerLabel, centerX, centerY + 1, { align: 'center' });
}

function pdfContrastColor(color: string): [number, number, number] {
  const hex = color.replace('#', '');
  if (hex.length !== 6) return ink;
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance < 0.48 ? [255, 255, 255] : ink;
}

function drawLinearPatternChartPdf(doc: jsPDF, chartPage: PatternChartPage): number {
  const { grid, startRow, startColumn } = chartPage;
  const cellSize = Math.max(2.5, Math.min(5, 160 / grid.width, 184 / grid.height));
  const labelWidth = 8;
  const startX = (210 - grid.width * cellSize - labelWidth) / 2 + labelWidth;
  const startY = 48;
  doc.setLineWidth(0.12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...muted);

  for (let column = 0; column < grid.width; column += 1) {
    doc.text(String(startColumn + column + 1), startX + (column + 0.5) * cellSize, startY - 3, { align: 'center' });
  }

  for (let displayRow = 0; displayRow < grid.height; displayRow += 1) {
    const localRow = grid.height - 1 - displayRow;
    const globalRow = startRow + localRow;
    const y = startY + displayRow * cellSize;
    doc.text(String(globalRow + 1), startX - 2.5, y + cellSize / 2 + 1, { align: 'right' });
    for (let column = 0; column < grid.width; column += 1) {
      const cell = grid.cells[`${column}-${localRow}`];
      const x = startX + column * cellSize;
      if (cell) {
        doc.setFillColor(cell.color);
        doc.rect(x, y, cellSize, cellSize, 'F');
      }
      doc.setDrawColor(211, 202, 211);
      doc.rect(x, y, cellSize, cellSize, 'S');
      if (cell && cellSize >= 3.4) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.min(5, cellSize * 0.72));
        doc.setTextColor(...pdfContrastColor(cell.color));
        doc.text(getStitch(cell.stitchId).abbreviation.slice(0, 3), x + cellSize / 2, y + cellSize / 2 + 1, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(...muted);
      }
    }
  }

  return Math.min(258, startY + grid.height * cellSize + 8);
}

function addPatternVisualPdf(doc: jsPDF, project: Project): void {
  const pattern = project.pattern;
  const circle = getPatternShape(pattern) === 'circle';
  const options: PatternChartPageOptions = { linearColumns: 40, linearRows: 40, circleRounds: 12 };
  const pageCount = getPatternChartPageCount(pattern, options);

  for (let page = 0; page < pageCount; page += 1) {
    const chartPage = getPatternChartPage(pattern, page, options);
    const { grid, startRow, endRow, startColumn, endColumn } = chartPage;
    doc.addPage();
    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`Patron visuel — ${circle ? 'en cercle' : 'en ligne'}`, 18, 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    const location = circle
      ? `Tours ${startRow + 1}–${endRow} sur ${pattern.rowCount}`
      : `Rangs ${startRow + 1}–${endRow} · mailles ${startColumn + 1}–${endColumn} sur ${pattern.stitchCount}`;
    doc.text(`Partie ${page + 1} / ${pageCount} · ${location}`, 18, 29);
    doc.setFontSize(7);
    doc.text('Schéma indicatif de la répétition du point — les façonnages restent dans les instructions.', 18, 36);

    if (circle) {
      drawCircleGrid(doc, grid, page > 0 ? `TOUR ${startRow + 1}` : 'CENTRE');
      addGridLegend(doc, grid, 232);
    } else {
      const legendY = drawLinearPatternChartPdf(doc, chartPage);
      addGridLegend(doc, grid, legendY);
    }
  }
}

export function buildGridPdf(grid: GridPattern): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  if (isCircleGrid(grid)) {
    addHeader(doc, grid.name, `Cercle de ${grid.height} tours · ${grid.width} mailles max · ${formatDate(grid.updatedAt)}`);
    drawCircleGrid(doc, grid);
    addGridLegend(doc, grid, 232);
    addFooters(doc);
    return doc;
  }

  addHeader(doc, grid.name, `Grille de ${grid.width} × ${grid.height} mailles · ${formatDate(grid.updatedAt)}`);

  const cellSize = Math.max(2, Math.min(8, 170 / grid.width, 180 / grid.height));
  const gridWidth = cellSize * grid.width;
  const startX = (210 - gridWidth) / 2;
  const startY = 76;
  doc.setLineWidth(0.15);

  for (let row = 0; row < grid.height; row += 1) {
    for (let column = 0; column < grid.width; column += 1) {
      const cell = grid.cells[`${column}-${row}`];
      const x = startX + column * cellSize;
      const y = startY + row * cellSize;
      if (cell) {
        doc.setFillColor(cell.color);
        doc.rect(x, y, cellSize, cellSize, 'F');
      }
      doc.setDrawColor(211, 202, 211);
      doc.rect(x, y, cellSize, cellSize, 'S');
      if (cell && cellSize >= 6) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.min(6, cellSize * 0.8));
        doc.setTextColor(48, 38, 51);
        doc.text(getStitch(cell.stitchId).abbreviation.slice(0, 3), x + cellSize / 2, y + cellSize / 2 + 1, { align: 'center' });
      }
    }
  }

  const legendY = Math.min(270, startY + grid.height * cellSize + 10);
  addGridLegend(doc, grid, legendY);
  addFooters(doc);
  return doc;
}

export async function savePdf(doc: jsPDF, filename: string): Promise<boolean> {
  if (window.__TAURI_INTERNALS__) {
    const [{ save }, { writeFile }, { documentDir, join }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
      import('@tauri-apps/api/path'),
    ]);
    const defaultPath = await join(await documentDir(), filename);
    const path = await save({
      defaultPath,
      filters: [{ name: 'Document PDF', extensions: ['pdf'] }],
    });
    if (!path) return false;
    await writeFile(path, new Uint8Array(doc.output('arraybuffer')));
    return true;
  }
  doc.save(filename);
  return true;
}

export async function downloadPatternPdf(project: Project): Promise<boolean> {
  return savePdf(buildPatternPdf(project), `${safeFileName(project.name)}.pdf`);
}

export async function downloadGridPdf(grid: GridPattern): Promise<boolean> {
  return savePdf(buildGridPdf(grid), `${safeFileName(grid.name)}-grille.pdf`);
}
