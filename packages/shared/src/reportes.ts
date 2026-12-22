import { z } from 'zod';

// Respuesta de GET /api/indicadores/reporte. Solo agregados: nunca datos personales.
const cantidad = z.number().int().nonnegative();
const fila = z.object({ clave: z.string(), etiqueta: z.string(), cantidad });
const resumen = z.object({
  creadas: cantidad,
  resueltas: cantidad,
  abiertas: cantidad,
  vencidas: cantidad,
  reabiertas: cantidad,
  escaladas: cantidad,
  medianaResolucionHoras: z.number().nullable(),
  medianaPrimeraRespuestaHoras: z.number().nullable(),
  cumplimientoPlazoPct: z.number().nullable(),
});

export const respuestaReporte = z.object({
  filtros: z
    .object({ desde: z.string(), hasta: z.string(), zonaHoraria: z.string() })
    .passthrough(),
  resumen,
  anterior: z.object({ desde: z.string(), hasta: z.string(), resumen }).nullable(),
  serie: z.array(z.object({ periodo: z.string(), creadas: cantidad, resueltas: cantidad })),
  porEstado: z.array(fila),
  porTema: z.array(fila),
  porCanal: z.array(fila),
  porArea: z.array(fila),
  porPrioridad: z.array(fila),
  porOperadora: z.array(fila.extend({ resueltas: cantidad })),
  mapaCalor: z.array(
    z.object({
      dia: z.number().int().min(0).max(6),
      hora: z.number().int().min(0).max(23),
      cantidad,
    }),
  ),
  dispersion: z.array(z.object({ mensajes: cantidad, horas: z.number(), prioridad: z.string() })),
  histograma: z.array(z.object({ tramo: z.string(), cantidad })),
  avisos: z.object({
    total: cantidad,
    porEstado: z.array(z.object({ estado: z.string(), cantidad })),
  }),
  altas: z.array(z.object({ periodo: z.string(), cantidad })),
});
export type RespuestaReporte = z.infer<typeof respuestaReporte>;
export type ResumenReporte = RespuestaReporte['resumen'];

// Gráficos propios de Indicadores: qué se mide (datos del reporte) y cómo se dibuja.
export const MEDIDAS_GRAFICO = [
  'serie',
  'altas',
  'porEstado',
  'porTema',
  'porCanal',
  'porArea',
  'porPrioridad',
  'porOperadora',
  'histograma',
  'avisos',
  'dispersion',
] as const;
export const TIPOS_GRAFICO = [
  'barras',
  'horizontales',
  'linea',
  'area',
  'apiladas',
  'puntos',
  'dona',
  'torta',
  'dispersion',
] as const;
export const graficoGuardadoEntrada = z.object({
  titulo: z.string().trim().min(1).max(80),
  medida: z.enum(MEDIDAS_GRAFICO),
  tipo: z.enum(TIPOS_GRAFICO),
});
export type GraficoGuardadoEntrada = z.infer<typeof graficoGuardadoEntrada>;
export type GraficoGuardado = GraficoGuardadoEntrada & { id: string };
