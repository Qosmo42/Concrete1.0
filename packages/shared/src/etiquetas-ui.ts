import { z } from 'zod';

// Etiquetas de la interfaz que cambian según el rubro de la organización.
// En el código y la base la entidad sigue llamándose `afiliados`.
export const etiquetasUiSchema = z.object({
  afiliado: z.string().trim().min(1),
  afiliados: z.string().trim().min(1),
  padron: z.string().trim().min(1),
  delegacion: z.string().trim().min(1),
  empleador: z.string().trim().min(1),
});

export type EtiquetasUi = z.infer<typeof etiquetasUiSchema>;

export const ETIQUETAS_UI_POR_DEFECTO: EtiquetasUi = {
  afiliado: 'afiliado',
  afiliados: 'afiliados',
  padron: 'padrón',
  delegacion: 'delegación',
  empleador: 'lugar de trabajo',
};

export function resolverEtiquetasUi(guardadas: unknown): EtiquetasUi {
  const parcial = etiquetasUiSchema.partial().safeParse(guardadas);
  return { ...ETIQUETAS_UI_POR_DEFECTO, ...(parcial.success ? parcial.data : {}) };
}
