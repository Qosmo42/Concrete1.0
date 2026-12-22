import type { GraficoGuardado as GraficoGuardadoApi, RespuestaReporte } from '@plataforma/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import {
  type DatosGrafico,
  GraficoUniversal,
  TIPOS_GRAFICO_TODOS,
} from '../componentes/graficos/universal';
import { Boton } from '../componentes/ui/boton';
import { Campo, Entrada, Selector } from '../componentes/ui/campos';
import { Dialogo } from '../componentes/ui/dialogo';
import { EstadoVacio } from '../componentes/ui/estados';
import { avisoBreve, confirmar, mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { type Agrupar, etiquetaPeriodo } from '../lib/reportes/fechas';
import { t } from '../textos/es-ar';

const ti = t.indicadores;
const tm = t.miGrafico;

type Tipo = GraficoGuardado['tipo'];

/** Qué se puede medir: cada medida sale de un dato que ya trae el reporte (columnas de la base). */
type Medida = {
  clave: GraficoGuardado['medida'];
  etiqueta: string;
};

const MEDIDAS: Medida[] = [
  { clave: 'serie', etiqueta: ti.graficos.serie },
  { clave: 'altas', etiqueta: ti.graficos.altas },
  { clave: 'porEstado', etiqueta: ti.graficos.porEstado },
  { clave: 'porTema', etiqueta: ti.graficos.porTema },
  { clave: 'porCanal', etiqueta: ti.graficos.porCanal },
  { clave: 'porArea', etiqueta: ti.graficos.porArea },
  { clave: 'porPrioridad', etiqueta: ti.graficos.porPrioridad },
  { clave: 'porOperadora', etiqueta: ti.graficos.porOperadora },
  { clave: 'histograma', etiqueta: ti.graficos.histograma },
  { clave: 'avisos', etiqueta: ti.graficos.avisos },
  { clave: 'dispersion', etiqueta: ti.graficos.dispersion },
];

type GraficoGuardado = GraficoGuardadoApi;

/** Los gráficos propios se guardan en la base, por usuario: los ve en cualquier dispositivo. */
function useGuardados() {
  const cliente = useQueryClient();
  const clave = ['graficos-propios'];
  const consulta = useQuery({
    queryKey: clave,
    queryFn: () => api<GraficoGuardadoApi[]>('/indicadores/graficos'),
  });
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });
  const crear = useMutation({
    mutationFn: (d: Omit<GraficoGuardadoApi, 'id'>) =>
      api('/indicadores/graficos', { metodo: 'POST', cuerpo: d }),
    onSuccess: refrescar,
    onError: (e) => mostrarError(e instanceof Error ? e.message : t.error.titulo),
  });
  const editar = useMutation({
    mutationFn: ({ id, ...d }: GraficoGuardadoApi) =>
      api(`/indicadores/graficos/${id}`, { metodo: 'PUT', cuerpo: d }),
    onSuccess: refrescar,
    onError: (e) => mostrarError(e instanceof Error ? e.message : t.error.titulo),
  });
  const borrar = useMutation({
    mutationFn: (id: string) => api(`/indicadores/graficos/${id}`, { metodo: 'DELETE' }),
    onSuccess: refrescar,
    onError: (e) => mostrarError(e instanceof Error ? e.message : t.error.titulo),
  });
  return { lista: consulta.data ?? [], cargando: consulta.isPending, crear, editar, borrar };
}

const filas = (xs: { etiqueta?: string; estado?: string; cantidad: number }[]) =>
  xs.map((x) => ({ clave: x.etiqueta ?? x.estado ?? '', cantidad: x.cantidad }));

function datosDe(medida: string, d: RespuestaReporte, agrupar: Agrupar): DatosGrafico {
  if (medida === 'serie')
    return {
      clase: 'serie',
      periodos: d.serie.map((p) => etiquetaPeriodo(p.periodo, agrupar)),
      series: [
        { nombre: ti.creadas, valores: d.serie.map((p) => p.creadas) },
        { nombre: ti.resueltas, valores: d.serie.map((p) => p.resueltas) },
      ],
    };
  if (medida === 'altas')
    return {
      clase: 'serie',
      periodos: d.altas.map((p) => etiquetaPeriodo(p.periodo, agrupar)),
      series: [{ nombre: ti.graficos.altas, valores: d.altas.map((p) => p.cantidad) }],
    };
  if (medida === 'dispersion') {
    const prioridades = [...new Set(d.dispersion.map((x) => x.prioridad))];
    return {
      clase: 'dispersion',
      ejeX: ti.ejeMensajes,
      ejeY: ti.ejeHoras,
      series: prioridades.map((p) => ({
        nombre: (t.prioridades as Record<string, string>)[p] ?? p,
        puntos: d.dispersion
          .filter((x) => x.prioridad === p)
          .map((x) => ({ x: x.mensajes, y: x.horas })),
      })),
    };
  }
  if (medida === 'histograma')
    return {
      clase: 'categorias',
      filas: d.histograma.map((h) => ({ clave: h.tramo, cantidad: h.cantidad })),
    };
  const origen: Record<string, { etiqueta?: string; estado?: string; cantidad: number }[]> = {
    porEstado: d.porEstado,
    porTema: d.porTema,
    porCanal: d.porCanal,
    porArea: d.porArea,
    porPrioridad: d.porPrioridad,
    porOperadora: d.porOperadora,
    avisos: d.avisos.porEstado,
  };
  return { clase: 'categorias', filas: filas(origen[medida] ?? []) };
}

function GraficoPropio({
  g,
  d,
  agrupar,
  acciones,
}: {
  g: GraficoGuardado;
  d: RespuestaReporte;
  agrupar: Agrupar;
  acciones: ReactNode;
}) {
  return (
    <GraficoUniversal
      id={`mio-${g.id}`}
      titulo={g.titulo}
      datos={datosDe(g.medida, d, agrupar)}
      inicial={g.tipo}
      tipo={g.tipo}
      selector={acciones}
    />
  );
}

function Formulario({
  inicial,
  abierto,
  alCerrar,
  alGuardar,
}: {
  inicial: GraficoGuardado | null;
  abierto: boolean;
  alCerrar: () => void;
  alGuardar: (g: Omit<GraficoGuardado, 'id'>) => void;
}) {
  const [titulo, setTitulo] = useState('');
  const [medida, setMedida] = useState<GraficoGuardado['medida']>(MEDIDAS[0]?.clave ?? 'serie');
  const [tipo, setTipo] = useState<Tipo>('barras');
  useEffect(() => {
    if (!abierto) return;
    setTitulo(inicial?.titulo ?? '');
    setMedida(inicial?.medida ?? MEDIDAS[0]?.clave ?? 'serie');
    setTipo(inicial?.tipo ?? 'barras');
  }, [abierto, inicial]);
  const m = MEDIDAS.find((x) => x.clave === medida) ?? (MEDIDAS[0] as Medida);
  const tipoValido = tipo;
  return (
    <Dialogo
      abierto={abierto}
      alCambiar={(a) => !a && alCerrar()}
      titulo={inicial ? tm.tituloEditar : tm.tituloForm}
      descripcion={tm.descripcion}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          alGuardar({ titulo: titulo.trim() || m.etiqueta, medida, tipo: tipoValido });
        }}
      >
        <Campo etiqueta={tm.campoMedida}>
          <Selector
            value={medida}
            onChange={(e) => setMedida(e.target.value as GraficoGuardado['medida'])}
          >
            {MEDIDAS.map((x) => (
              <option key={x.clave} value={x.clave}>
                {x.etiqueta}
              </option>
            ))}
          </Selector>
        </Campo>
        <Campo etiqueta={tm.campoTipo}>
          <Selector value={tipoValido} onChange={(e) => setTipo(e.target.value as Tipo)}>
            {TIPOS_GRAFICO_TODOS.map((x) => (
              <option key={x} value={x}>
                {(ti.tipos as Record<string, string>)[x]}
              </option>
            ))}
          </Selector>
        </Campo>
        <Campo etiqueta={tm.campoTitulo} ayuda={tm.campoTituloAyuda}>
          <Entrada
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder={m.etiqueta}
            maxLength={80}
          />
        </Campo>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Boton type="button" variante="secundario" onClick={alCerrar}>
            {tm.cancelar}
          </Boton>
          <Boton type="submit">{tm.guardar}</Boton>
        </div>
      </form>
    </Dialogo>
  );
}

/** Sección "Mis gráficos": cada persona arma los suyos con las medidas del reporte y quedan guardados. */
export function MisGraficos({ d, agrupar }: { d: RespuestaReporte; agrupar: Agrupar }) {
  const { lista, cargando, crear, editar, borrar: eliminar } = useGuardados();
  const [editando, setEditando] = useState<GraficoGuardado | null>(null);
  const [abierto, setAbierto] = useState(false);

  async function guardar(datos: Omit<GraficoGuardado, 'id'>) {
    const ok = await confirmar({
      titulo: tm.confirmarGuardar,
      texto: tm.confirmarGuardarTexto,
      confirmar: tm.guardar,
    });
    if (!ok) return;
    try {
      if (editando) await editar.mutateAsync({ id: editando.id, ...datos });
      else await crear.mutateAsync(datos);
    } catch {
      return;
    }
    setAbierto(false);
    setEditando(null);
    await avisoBreve(tm.guardado);
  }
  async function borrar(g: GraficoGuardado) {
    const ok = await confirmar({
      titulo: tm.confirmarBorrar,
      texto: tm.confirmarBorrarTexto,
      confirmar: tm.borrar,
      peligrosa: true,
    });
    if (!ok) return;
    try {
      await eliminar.mutateAsync(g.id);
    } catch {
      return;
    }
    await avisoBreve(tm.borrado);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[68ch] text-sm text-tinta-suave">{tm.descripcion}</p>
        <Boton
          onClick={() => {
            setEditando(null);
            setAbierto(true);
          }}
        >
          <Plus className="size-4" strokeWidth={1.6} aria-hidden />
          {tm.nuevo}
        </Boton>
      </div>
      {cargando ? null : lista.length === 0 ? (
        <EstadoVacio titulo={tm.vacioTitulo} descripcion={tm.vacioDescripcion} />
      ) : (
        <div className="grid gap-x-8 gap-y-10 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]">
          {lista.map((g) => (
            <GraficoPropio
              key={g.id}
              g={g}
              d={d}
              agrupar={agrupar}
              acciones={
                <span className="inline-flex gap-1">
                  <Boton
                    variante="fantasma"
                    tamano="sm"
                    aria-label={`${tm.editar}: ${g.titulo}`}
                    onClick={() => {
                      setEditando(g);
                      setAbierto(true);
                    }}
                  >
                    <Pencil className="size-4" strokeWidth={1.6} aria-hidden />
                    {tm.editar}
                  </Boton>
                  <Boton
                    variante="fantasma"
                    tamano="sm"
                    aria-label={`${tm.borrar}: ${g.titulo}`}
                    onClick={() => void borrar(g)}
                  >
                    <Trash2 className="size-4" strokeWidth={1.6} aria-hidden />
                    {tm.borrar}
                  </Boton>
                </span>
              }
            />
          ))}
        </div>
      )}
      <Formulario
        inicial={editando}
        abierto={abierto}
        alCerrar={() => {
          setAbierto(false);
          setEditando(null);
        }}
        alGuardar={(datos) => void guardar(datos)}
      />
    </div>
  );
}
