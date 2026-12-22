import {
  construirTema,
  ESTADOS_CONSULTA,
  type ModoTema,
  razonDeContraste,
  TEMA_NEUTRO,
} from '@plataforma/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import { SelectorModo } from '../componentes/selector-modo';
import { Boton } from '../componentes/ui/boton';
import {
  AreaDeTexto,
  Campo,
  Casilla,
  Entrada,
  Interruptor,
  Selector,
} from '../componentes/ui/campos';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Folio } from '../componentes/ui/folio';
import { Etiqueta, InsigniaEstado } from '../componentes/ui/insignias';
import { avisar } from '../componentes/ui/notificaciones';
import { NumeroGrande } from '../componentes/ui/numero-grande';
import { ReglaPlazo } from '../componentes/ui/regla-plazo';
import { Sello } from '../componentes/ui/sello';
import { confirmar } from '../lib/alertas';
import { api } from '../lib/api';
import { modoEfectivo } from '../lib/tema';
import { t } from '../textos/es-ar';

type OrgTema = { slug: string; nombre: string; colorPrincipal: string; colorAcento: string };
type Marca = { colorPrincipal: string; colorAcento: string };

const HORA = 3_600_000;

function Muestra({ modo, marca, titulo }: { modo: ModoTema; marca: Marca; titulo: string }) {
  const tema = construirTema(marca, modo);
  const contraste = razonDeContraste(tema['--color-sobre-principal'], tema['--color-principal']);
  const ahora = Date.now();
  return (
    <div data-tema={modo} style={tema as CSSProperties} className="flex-1 bg-papel text-tinta">
      <h2 className="border-b border-linea bg-papel-2 px-5 py-3 font-display text-[22px] leading-tight">
        {titulo}
      </h2>
      <div className="space-y-5 px-5 pb-5">
        <div className="flex items-center justify-between gap-3">
          <p className="folio">{modo === 'claro' ? t.temasGaleria.claro : t.temasGaleria.oscuro}</p>
          <Sello tono={contraste >= 4.5 ? 'ok' : 'peligro'} chico>
            {t.temasGaleria.contraste(contraste.toFixed(1))}
          </Sello>
        </div>

        <div className="flex flex-wrap items-end gap-6">
          <NumeroGrande valor={142} tamano={56} />
          <p className="font-display text-[22px] leading-tight text-tinta">Título de panel</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Boton>Principal</Boton>
          <Boton variante="acento">Acento</Boton>
          <Boton variante="secundario">Secundario</Boton>
          <Boton variante="fantasma">Fantasma</Boton>
          <Boton variante="peligro">Peligro</Boton>
          <Boton disabled>Deshabilitado</Boton>
          <Boton tamano="sm">
            <Plus className="size-4" strokeWidth={1.5} aria-hidden />
            Chico
          </Boton>
          <Boton cargando>Guardando</Boton>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Campo de texto">
            <Entrada placeholder="Escribí algo" />
          </Campo>
          <Campo etiqueta="Selector">
            <Selector defaultValue="a">
              <option value="a">Opción A</option>
            </Selector>
          </Campo>
          <div className="sm:col-span-2">
            <Campo etiqueta="Área de texto" ayuda="Texto de ayuda">
              <AreaDeTexto rows={2} />
            </Campo>
          </div>
          <div className="flex items-center gap-2 text-[13px]">
            <Casilla defaultChecked aria-label="Casilla" /> Casilla
          </div>
          <div className="flex items-center gap-2 text-[13px]">
            <Interruptor defaultChecked aria-label="Interruptor" /> Interruptor
          </div>
        </div>

        <div className="space-y-2">
          <p className="folio">{t.temasGaleria.sellos}</p>
          <div className="flex flex-wrap gap-2">
            {ESTADOS_CONSULTA.map((e) => (
              <InsigniaEstado key={e} estado={e} />
            ))}
            <Etiqueta tono="peligro">Urgente</Etiqueta>
            <Etiqueta tono="aviso">Reabierta</Etiqueta>
          </div>
        </div>

        <div className="space-y-3 border-t border-linea pt-4">
          <p className="folio">
            {t.temasGaleria.plazo} · <Folio numero={142} hora="14:32" />
          </p>
          <ReglaPlazo inicio={ahora - 6 * HORA} vence={ahora + 2 * HORA} ahora={ahora} />
          <ReglaPlazo
            inicio={ahora - 7 * HORA}
            vence={ahora + 40 * 60_000}
            ahora={ahora}
            urgente
            fueraDeHorario
          />
          <ReglaPlazo inicio={ahora - 9 * HORA} vence={ahora - 2 * HORA} ahora={ahora} />
        </div>

        <div className="space-y-2 border-t border-linea pt-4">
          <p className="folio">{t.temasGaleria.tipografia}</p>
          <p className="text-[13px]">
            <span className="font-semibold text-principal-texto">Texto de marca</span> sobre papel ·{' '}
            <span className="text-tinta-suave">tinta suave</span> ·{' '}
            <span className="font-mono text-xs">mono 14:32</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" onClick={() => avisar.success(t.temasGaleria.avisoDemo)}>
            {t.temasGaleria.probarAviso}
          </Boton>
          <Boton
            variante="secundario"
            onClick={() =>
              void confirmar({
                titulo: '¿Resolver la consulta?',
                texto: 'Podés reabrirla si el afiliado vuelve a escribir.',
                confirmar: 'Resolver',
              })
            }
          >
            Probar confirmación
          </Boton>
        </div>
      </div>
    </div>
  );
}

function Organizacion({ titulo, marca, modo }: { titulo: string; marca: Marca; modo: ModoTema }) {
  return (
    <section className="flex min-w-0 flex-col border border-linea">
      <Muestra modo={modo} marca={marca} titulo={titulo} />
    </section>
  );
}

export function Temas() {
  const orgs = useQuery({
    queryKey: ['dev-orgs'],
    queryFn: () => api<OrgTema[]>('/dev/organizaciones'),
  });
  const neutro: Marca = {
    colorPrincipal: TEMA_NEUTRO['--color-principal'],
    colorAcento: TEMA_NEUTRO['--color-acento'],
  };
  const marcas: Array<{ clave: string; titulo: string; marca: Marca }> = [
    { clave: 'neutro', titulo: t.temasGaleria.neutro, marca: neutro },
    ...(orgs.data ?? []).map((o) => ({
      clave: o.slug,
      titulo: t.temasGaleria.ejemplo(o.nombre),
      marca: { colorPrincipal: o.colorPrincipal, colorAcento: o.colorAcento },
    })),
  ];
  return (
    <div className="h-dvh overflow-auto bg-papel p-6 text-tinta">
      <EncabezadoPanel
        meta={modoEfectivo()}
        titulo={t.temas.titulo}
        descripcion={t.temas.descripcion}
        acciones={<SelectorModo />}
        className="mb-6"
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] gap-6">
        {(['claro', 'oscuro'] as const).flatMap((modo) =>
          marcas.map((m) => (
            <Organizacion
              key={`${m.clave}-${modo}`}
              titulo={m.titulo}
              marca={m.marca}
              modo={modo}
            />
          )),
        )}
      </div>
    </div>
  );
}
