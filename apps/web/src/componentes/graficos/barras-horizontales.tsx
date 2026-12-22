import { t } from '../../textos/es-ar';
import { MonoRoundedBarChart } from '../../vendor/amicro/mono-charts/MonoRoundedBarChart';
import { Marco } from './marco';
import { AlturaFija, useTemaAmicro } from './mono';
import { type FilaBarra, porcentaje, resumenBarras } from './resumen';

/** Categorías: ahora con las barras de Amicro (mono-charts), tal como vienen. */
export function BarrasHorizontales({
  id,
  titulo,
  filas,
  selector,
}: {
  id: string;
  titulo: string;
  filas: FilaBarra[];
  selector?: React.ReactNode;
  /** Se mantiene por compatibilidad: Amicro define sus propios colores. */
  destacar?: string;
}) {
  const tema = useTemaAmicro();
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumenBarras(titulo, filas)}
      vacio={total === 0}
      tabla={{
        titulo,
        columnas: [
          t.indicadores.colCategoria,
          t.indicadores.colCantidad,
          t.indicadores.colPorcentaje,
        ],
        filas: filas.map((f) => [f.clave, f.cantidad, `${porcentaje(f.cantidad, total)} %`]),
      }}
    >
      <AlturaFija>
        <MonoRoundedBarChart
          theme={tema}
          unidad=""
          nombres={[t.indicadores.colCantidad]}
          datos={filas.map((f) => ({ label: f.clave, primary: f.cantidad, secondary: 0 }))}
        />
      </AlturaFija>
    </Marco>
  );
}
