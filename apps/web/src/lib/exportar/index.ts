// Capa de exportación: todo sale de los mismos datos tabulares que se muestran en pantalla.
// exceljs y pdfmake se cargan con import() solo al exportar.

import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { construirCsv } from './csv';
import type { TablaDatos } from './tabla';

export type { Celda, TablaDatos } from './tabla';

export type SeccionExportable = { titulo: string; tabla: TablaDatos; imagen?: string };
export type DatosReporte = {
  organizacion: string;
  titulo: string;
  /** Pares [nombre, valor] de los filtros aplicados, incluido el rango de fechas. */
  filtros: [string, string][];
  secciones: SeccionExportable[];
};

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'reporte';

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportarCsv(nombre: string, ...tablas: TablaDatos[]) {
  descargar(
    new Blob([construirCsv(...tablas)], { type: 'text/csv;charset=utf-8' }),
    `${slug(nombre)}.csv`,
  );
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Arma el libro (hoja "Filtros" + una hoja por sección). Separado para poder probarlo sin descargar. */
export async function construirLibro(datos: DatosReporte) {
  const ExcelJS = (await import('exceljs')).default;
  const libro = new ExcelJS.Workbook();
  libro.creator = datos.organizacion;
  libro.created = new Date();
  const usados = new Set<string>();
  const nombreHoja = (base: string) => {
    let n = base.replace(/[\\/*?:[\]]/g, ' ').slice(0, 28) || 'Hoja';
    for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${n.slice(0, 26)} ${i}`;
    usados.add(n.toLowerCase());
    return n;
  };
  const cabecera = (fila: import('exceljs').Row) => {
    fila.font = { bold: true };
    fila.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9E6E2' } };
      c.border = { bottom: { style: 'medium' } };
    });
  };
  const hojaFiltros = libro.addWorksheet(nombreHoja('Filtros'));
  hojaFiltros.addRow([datos.organizacion]).font = { bold: true, size: 14 };
  hojaFiltros.addRow([datos.titulo]);
  hojaFiltros.addRow([]);
  cabecera(hojaFiltros.addRow(['Filtro', 'Valor']));
  for (const [k, v] of datos.filtros) hojaFiltros.addRow([k, v]);
  hojaFiltros.columns = [{ width: 28 }, { width: 44 }];
  for (const s of datos.secciones) {
    const hoja = libro.addWorksheet(nombreHoja(s.titulo));
    cabecera(hoja.addRow(s.tabla.columnas));
    for (const fila of s.tabla.filas) {
      const r = hoja.addRow(
        fila.map((c) => (typeof c === 'string' && ISO.test(c) ? new Date(`${c}T00:00:00`) : c)),
      );
      r.eachCell((c) => {
        if (c.value instanceof Date) c.numFmt = 'dd/mm/yyyy';
      });
    }
    hoja.columns = s.tabla.columnas.map((c, i) => ({
      width: Math.min(
        48,
        Math.max(c.length, ...s.tabla.filas.map((f) => String(f[i] ?? '').length)) + 2,
      ),
    }));
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return libro;
}

export async function exportarXlsx(nombre: string, datos: DatosReporte) {
  const buffer = await (await construirLibro(datos)).xlsx.writeBuffer();
  descargar(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${slug(nombre)}.xlsx`,
  );
}

/** Definición del PDF (encabezado de organización, filtros, fecha de generación, gráficos y tablas). */
export function definicionPdf(datos: DatosReporte, generado = new Date()) {
  const ahora = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeStyle: 'short' }).format(
    generado,
  );
  const contenido: Content[] = [
    { text: datos.organizacion, style: 'org' },
    { text: datos.titulo, style: 'titulo' },
    { text: `Generado el ${ahora}`, style: 'meta', margin: [0, 0, 0, 8] },
    {
      table: {
        widths: [120, '*'],
        body: datos.filtros.map(([k, v]) => [{ text: k, bold: true }, v]),
      },
      layout: 'lightHorizontalLines',
      fontSize: 9,
      margin: [0, 0, 0, 12],
    },
  ];
  for (const s of datos.secciones) {
    contenido.push({ text: s.titulo, style: 'seccion', unbreakable: false });
    if (s.imagen) contenido.push({ image: s.imagen, width: 480, margin: [0, 0, 0, 6] });
    contenido.push({
      table: {
        headerRows: 1,
        widths: s.tabla.columnas.map((_, i) => (i === 0 ? '*' : 'auto')),
        body: [
          s.tabla.columnas.map((c) => ({ text: c, bold: true, fillColor: '#e9e6e2' })),
          ...s.tabla.filas.map((f) =>
            f.map((c, i) => ({
              text:
                c === null
                  ? ''
                  : typeof c === 'number'
                    ? new Intl.NumberFormat('es-AR').format(c)
                    : c,
              alignment: i === 0 ? ('left' as const) : ('right' as const),
            })),
          ),
        ],
      },
      layout: 'lightHorizontalLines',
      fontSize: 9,
      margin: [0, 0, 0, 14],
    });
  }
  return {
    pageSize: 'A4',
    pageMargins: [40, 48, 40, 48],
    info: { title: datos.titulo, author: datos.organizacion },
    content: contenido,
    footer: (pagina: number, total: number) => ({
      text: `${datos.organizacion} · ${pagina} de ${total}`,
      alignment: 'center',
      fontSize: 8,
      margin: [0, 16, 0, 0],
    }),
    styles: {
      org: { fontSize: 10, color: '#555555' },
      titulo: { fontSize: 20, bold: true, margin: [0, 2, 0, 2] },
      meta: { fontSize: 9, color: '#555555' },
      seccion: { fontSize: 13, bold: true, margin: [0, 6, 0, 6] },
    },
  } satisfies TDocumentDefinitions;
}

export async function exportarPdf(nombre: string, datos: DatosReporte) {
  const pdfMake = (await import('pdfmake/build/pdfmake')).default;
  const vfs = (await import('pdfmake/build/vfs_fonts')).default;
  pdfMake.addVirtualFileSystem(vfs);
  await pdfMake.createPdf(definicionPdf(datos)).download(`${slug(nombre)}.pdf`);
}

// --- Imagen del gráfico (SVG con variables CSS resueltas, o PNG) ---
function serializarSvg(svg: SVGSVGElement): { texto: string; ancho: number; alto: number } {
  const caja = svg.getBoundingClientRect();
  const estilo = getComputedStyle(document.documentElement);
  const clon = svg.cloneNode(true) as SVGSVGElement;
  clon.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clon.setAttribute('width', String(Math.round(caja.width)));
  clon.setAttribute('height', String(Math.round(caja.height)));
  const fondo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  fondo.setAttribute('width', '100%');
  fondo.setAttribute('height', '100%');
  fondo.setAttribute('fill', 'var(--papel)');
  clon.prepend(fondo);
  const texto = new XMLSerializer()
    .serializeToString(clon)
    .replace(/var\((--[\w-]+)\)/g, (_, nombre: string) =>
      (estilo.getPropertyValue(nombre).trim() || '#000').replace(/"/g, "'"),
    );
  return { texto, ancho: Math.round(caja.width), alto: Math.round(caja.height) };
}

export async function svgAPng(svg: SVGSVGElement, escala = 2): Promise<string> {
  const { texto, ancho, alto } = serializarSvg(svg);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([texto], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    await new Promise<void>((ok, mal) => {
      img.onload = () => ok();
      img.onerror = () => mal(new Error('No se pudo generar la imagen.'));
      img.src = url;
    });
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho * escala;
    lienzo.height = alto * escala;
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('No se pudo generar la imagen.');
    ctx.scale(escala, escala);
    ctx.drawImage(img, 0, 0, ancho, alto);
    return lienzo.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportarImagen(svg: SVGSVGElement, nombre: string, formato: 'png' | 'svg') {
  if (formato === 'svg') {
    descargar(
      new Blob([serializarSvg(svg).texto], { type: 'image/svg+xml;charset=utf-8' }),
      `${slug(nombre)}.svg`,
    );
    return;
  }
  const dataUrl = await svgAPng(svg);
  descargar(await (await fetch(dataUrl)).blob(), `${slug(nombre)}.png`);
}
