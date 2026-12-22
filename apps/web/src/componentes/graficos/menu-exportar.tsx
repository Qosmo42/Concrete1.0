import { Download } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  type DatosReporte,
  exportarCsv,
  exportarImagen,
  exportarPdf,
  exportarXlsx,
  svgAPng,
} from '../../lib/exportar';
import { t } from '../../textos/es-ar';
import { Boton } from '../ui/boton';
import { avisar } from '../ui/notificaciones';

export type AccionesExportar = {
  nombre: string;
  csv: () => void;
  xlsx: () => Promise<void>;
  pdf: () => Promise<void>;
  png?: () => Promise<void>;
  svg?: () => Promise<void>;
};

/** Acciones de un gráfico: salen de su tabla y de su SVG. */
export function accionesDeGrafico(
  nombre: string,
  datos: (imagen?: string) => DatosReporte,
  figura: RefObject<HTMLElement | null>,
): AccionesExportar {
  const svg = () => figura.current?.querySelector<SVGSVGElement>('svg[data-grafico]') ?? null;
  const tabla = () => (datos().secciones[0] as DatosReporte['secciones'][number]).tabla;
  return {
    nombre,
    csv: () => exportarCsv(nombre, tabla()),
    xlsx: () => exportarXlsx(nombre, datos()),
    pdf: async () => {
      const s = svg();
      await exportarPdf(nombre, datos(s ? await svgAPng(s) : undefined));
    },
    png: async () => {
      const s = svg();
      if (s) await exportarImagen(s, nombre, 'png');
    },
    svg: async () => {
      const s = svg();
      if (s) await exportarImagen(s, nombre, 'svg');
    },
  };
}

/** Botón "Exportar" con CSV, Excel, PDF y (si hay gráfico) PNG y SVG. */
export function MenuExportar({
  acciones,
  etiqueta = t.indicadores.exportar,
}: {
  acciones: AccionesExportar;
  etiqueta?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        raiz.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);

  async function correr(fn: () => void | Promise<void>) {
    setAbierto(false);
    setOcupado(true);
    try {
      await fn();
      avisar.success(t.indicadores.exportado);
    } catch {
      avisar.error(t.indicadores.errorExportar);
    } finally {
      setOcupado(false);
    }
  }

  const items: [string, () => void | Promise<void>][] = [
    [t.indicadores.exportarCsv, acciones.csv],
    [t.indicadores.exportarExcel, acciones.xlsx],
    [t.indicadores.exportarPdf, acciones.pdf],
  ];
  if (acciones.png) items.push([t.indicadores.exportarPng, acciones.png]);
  if (acciones.svg) items.push([t.indicadores.exportarSvg, acciones.svg]);

  return (
    <div ref={raiz} className="relative">
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        aria-expanded={abierto}
        aria-haspopup="true"
        cargando={ocupado}
        onClick={() => setAbierto((a) => !a)}
        className="min-h-9 pointer-coarse:min-h-11"
      >
        <Download className="size-4" strokeWidth={1.5} aria-hidden />
        {etiqueta}
      </Boton>
      {abierto ? (
        <ul className="absolute right-0 z-20 mt-1 min-w-44 border border-linea bg-papel py-1 shadow-canto">
          {items.map(([nombre, fn]) => (
            <li key={nombre}>
              <button
                type="button"
                className="flex min-h-9 w-full items-center px-3 text-left text-[13px] text-tinta hover:bg-papel-3 focus-visible:bg-papel-3"
                onClick={() => void correr(fn)}
              >
                {nombre}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
