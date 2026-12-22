import { t } from '../../textos/es-ar';
import { MonoRoundedBarChart } from '../../vendor/amicro/mono-charts/MonoRoundedBarChart';
import { Marco } from './marco';
import { AlturaFija, useTemaAmicro } from './mono';
import { type FilaBarra, porcentaje, resumenHistograma } from './resumen';

/** Histograma de tramos con las barras de Amicro (mono-charts), tal como vienen. */
export function Histograma({
  id,
  titulo,
  tramos,
  selector,
}: {
  id: string;
  titulo: string;
  tramos: FilaBarra[];
  selector?: React.ReactNode;
  /** Se mantiene por compatibilidad: Amicro define sus propios colores. */
  destacar?: string;
}) {
  const tema = useTemaAmicro();
  const total = tramos.reduce((s, f) => s + f.cantidad, 0);
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumenHistograma(titulo, tramos)}
      vacio={total === 0}
      tabla={{
        titulo,
        columnas: [t.indicadores.colTramo, t.indicadores.colCantidad, t.indicadores.colPorcentaje],
        filas: tramos.map((f) => [f.clave, f.cantidad, `${porcentaje(f.cantidad, total)} %`]),
      }}
    >
      <AlturaFija>
        <MonoRoundedBarChart
          theme={tema}
          unidad=""
          nombres={[t.indicadores.colCantidad]}
          datos={tramos.map((f) => ({ label: f.clave, primary: f.cantidad, secondary: 0 }))}
        />
      </AlturaFija>
    </Marco>
  );
}
