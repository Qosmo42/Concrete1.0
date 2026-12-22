import type { RespuestaReporte } from '@plataforma/shared';
import type { EntradaRegistro } from '../componentes/graficos';
import {
  type DatosReporte,
  exportarCsv,
  exportarPdf,
  exportarXlsx,
  type SeccionExportable,
  svgAPng,
  type TablaDatos,
} from '../lib/exportar';
import type { Filtros } from '../lib/reportes/filtros';
import { t } from '../textos/es-ar';

const ti = t.indicadores;

export function filtrosComoTexto(
  f: Filtros,
  nombres: { tema?: string; area?: string },
): [string, string][] {
  const fila: [string, string][] = [
    [ti.periodo, ti.atajos[f.atajo]],
    [ti.desde, f.desde],
    [ti.hasta, f.hasta],
    [ti.agrupar, ti.agruparOpciones[f.agrupar]],
    [ti.comparar, f.comparar ? 'Sí' : 'No'],
  ];
  if (f.tema) fila.push([ti.tema, nombres.tema ?? f.tema]);
  if (f.area) fila.push([ti.area, nombres.area ?? f.area]);
  if (f.canal) fila.push([ti.canal, (t.canales as Record<string, string>)[f.canal] ?? f.canal]);
  if (f.estado) fila.push([ti.estado, (t.estados as Record<string, string>)[f.estado] ?? f.estado]);
  if (f.prioridad)
    fila.push([
      ti.prioridad,
      (t.prioridades as Record<string, string>)[f.prioridad] ?? f.prioridad,
    ]);
  return fila;
}

export function tablaResumen(d: RespuestaReporte): TablaDatos {
  const r = d.resumen;
  const a = d.anterior?.resumen;
  const filas: [string, number | null, number | null][] = [
    [ti.creadas, r.creadas, a?.creadas ?? null],
    [ti.resueltas, r.resueltas, a?.resueltas ?? null],
    [ti.abiertas, r.abiertas, a?.abiertas ?? null],
    [ti.vencidas, r.vencidas, a?.vencidas ?? null],
    [ti.escaladas, r.escaladas, a?.escaladas ?? null],
    [ti.reabiertas, r.reabiertas, a?.reabiertas ?? null],
    [
      `${ti.primeraRespuesta} (h)`,
      r.medianaPrimeraRespuestaHoras,
      a?.medianaPrimeraRespuestaHoras ?? null,
    ],
    [`${ti.resolucion} (h)`, r.medianaResolucionHoras, a?.medianaResolucionHoras ?? null],
    [`${ti.cumplimiento} (%)`, r.cumplimientoPlazoPct, a?.cumplimientoPlazoPct ?? null],
  ];
  return {
    titulo: 'Resumen',
    columnas: d.anterior ? ['Indicador', 'Período', 'Período anterior'] : ['Indicador', 'Período'],
    filas: filas.map(([n, v, p]) => (d.anterior ? [n, v, p] : [n, v])),
  };
}

/** Junta el resumen y todos los gráficos montados (en orden de pantalla). */
export async function reunirReporte(
  organizacion: string,
  datos: RespuestaReporte,
  filtros: [string, string][],
  registro: Map<string, EntradaRegistro>,
  conImagenes: boolean,
): Promise<DatosReporte> {
  const secciones: SeccionExportable[] = [{ titulo: 'Resumen', tabla: tablaResumen(datos) }];
  const figuras = [...document.querySelectorAll<HTMLElement>('[data-grafico-id]')];
  for (const fig of figuras) {
    const e = registro.get(fig.dataset.graficoId ?? '');
    if (!e) continue;
    const svg = conImagenes ? fig.querySelector<SVGSVGElement>('svg[data-grafico]') : null;
    secciones.push({
      titulo: e.titulo,
      tabla: e.tabla,
      ...(svg ? { imagen: await svgAPng(svg) } : {}),
    });
  }
  return { organizacion, titulo: t.indicadores.titulo, filtros, secciones };
}

export async function exportarReporte(formato: 'csv' | 'xlsx' | 'pdf', datos: DatosReporte) {
  const nombre = `${datos.titulo} ${datos.filtros.find(([k]) => k === ti.desde)?.[1] ?? ''} ${datos.filtros.find(([k]) => k === ti.hasta)?.[1] ?? ''}`;
  if (formato === 'csv') {
    exportarCsv(
      nombre,
      { titulo: 'Filtros', columnas: ['Filtro', 'Valor'], filas: datos.filtros },
      ...datos.secciones.map((s) => s.tabla),
    );
  } else if (formato === 'xlsx') await exportarXlsx(nombre, datos);
  else await exportarPdf(nombre, datos);
}
