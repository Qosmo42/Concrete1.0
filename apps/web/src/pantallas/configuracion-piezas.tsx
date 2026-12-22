import { construirTema, type ModoTema, razonDeContraste } from '@plataforma/shared';
import type { ReactNode } from 'react';
import { Boton } from '../componentes/ui/boton';
import { Sello } from '../componentes/ui/sello';
import { cn } from '../lib/clases';
import { t } from '../textos/es-ar';

/** Fila de formulario: etiqueta arriba, separada de la siguiente por un filete. */
export function Fila({ children, ancha = false }: { children: ReactNode; ancha?: boolean }) {
  return (
    <div className={cn('min-w-0 border-b border-linea py-4', ancha && '@3xl:col-span-2')}>
      {children}
    </div>
  );
}

/** Grilla fluida de filas: 1 columna angosta, 2 cuando el contenido tiene lugar. */
export function GrillaFormulario({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid border-t border-linea @3xl:grid-cols-2 @3xl:gap-x-10', className)}>
      {children}
    </div>
  );
}

/** Guardado fijo al pie del área de trabajo, con el estado "sin guardar". */
export function PieGuardado({
  sucio,
  pendiente,
  etiqueta = t.comun.guardar,
  deshabilitado = false,
}: {
  sucio: boolean;
  pendiente: boolean;
  etiqueta?: string;
  deshabilitado?: boolean;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-linea bg-papel px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] @3xl:-mx-6 @3xl:px-6">
      <p role="status" className="min-w-0">
        {sucio ? (
          <Sello tono="aviso" chico>
            {t.config.sinGuardar}
          </Sello>
        ) : (
          <span className="folio normal-case">{t.config.guardado}</span>
        )}
      </p>
      <Boton
        type="submit"
        cargando={pendiente}
        disabled={!sucio || deshabilitado}
        className="pointer-coarse:min-h-11"
      >
        {etiqueta}
      </Boton>
    </div>
  );
}

const una = (n: number) =>
  new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
const AA = 4.5;

function Contraste({ etiqueta, razon }: { etiqueta: string; razon: number }) {
  const ok = razon >= AA;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-linea py-1.5 text-[13px]">
      <span>{etiqueta}</span>
      <span className="folio normal-case text-tinta">
        {t.config.contraste(una(razon), ok ? t.config.aprobado : t.config.noAprobado)}
        <span aria-hidden> {ok ? '✓' : '✕'}</span>
      </span>
    </li>
  );
}

/** Muestra en vivo de papel y tinta con el color de marca, en claro y oscuro, y su contraste calculado. */
export function MuestraDeMarca({ principal, acento }: { principal: string; acento: string }) {
  const modos: ModoTema[] = ['claro', 'oscuro'];
  const temas = modos.map((m) => {
    try {
      return {
        modo: m,
        tema: construirTema({ colorPrincipal: principal, colorAcento: acento }, m),
      };
    } catch {
      return null;
    }
  });
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 @lg:grid-cols-2">
        {temas.map((x) =>
          x ? (
            <div
              key={x.modo}
              className="border border-linea p-3"
              style={{ background: x.tema['--papel'], color: x.tema['--tinta'] }}
            >
              <p
                className="font-mono text-[11px] uppercase tracking-wide"
                style={{ color: x.tema['--tinta-suave'] }}
              >
                {x.modo === 'claro' ? t.config.claro : t.config.oscuro} · {t.config.papel}
              </p>
              <p
                className="mt-1 font-display text-[28px] leading-none"
                style={{ color: x.tema['--color-principal-texto'] }}
              >
                Aa 0142
              </p>
              <p className="mt-1 text-[13px]">{t.config.tinta}: texto de ejemplo sobre papel.</p>
              <div className="mt-3 flex items-center gap-2">
                <span
                  className="inline-flex h-8 items-center px-3 text-[13px] font-medium"
                  style={{
                    background: x.tema['--color-principal'],
                    color: x.tema['--color-sobre-principal'],
                  }}
                >
                  {t.config.textoSobreColor}
                </span>
                <span
                  className="size-5 border"
                  style={{ background: x.tema['--color-acento'], borderColor: x.tema['--tinta'] }}
                />
              </div>
            </div>
          ) : null,
        )}
      </div>
      {temas.map((x) =>
        x ? (
          <ul key={x.modo} aria-label={`Contraste en modo ${x.modo}`}>
            <Contraste
              etiqueta={`${x.modo === 'claro' ? t.config.claro : t.config.oscuro} · ${t.config.textoSobrePapel}`}
              razon={razonDeContraste(x.tema['--tinta'], x.tema['--papel'])}
            />
            <Contraste
              etiqueta={`${x.modo === 'claro' ? t.config.claro : t.config.oscuro} · ${t.config.marcaSobrePapel}`}
              razon={razonDeContraste(x.tema['--color-principal-texto'], x.tema['--papel'])}
            />
            <Contraste
              etiqueta={`${x.modo === 'claro' ? t.config.claro : t.config.oscuro} · ${t.config.textoSobreColor}`}
              razon={razonDeContraste(
                x.tema['--color-sobre-principal'],
                x.tema['--color-principal'],
              )}
            />
          </ul>
        ) : null,
      )}
    </div>
  );
}
