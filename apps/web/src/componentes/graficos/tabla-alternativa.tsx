import { t } from '../../textos/es-ar';

/** Tabla con los mismos datos que el gráfico, plegada pero accesible por teclado. */
export function TablaAlternativa({
  titulo,
  columnas,
  filas,
}: {
  titulo: string;
  columnas: [string, string] | [string, string, string];
  filas: (string | number)[][];
}) {
  return (
    <details className="group mt-3 text-[13px]">
      <summary className="folio inline-flex min-h-8 cursor-pointer items-center gap-2 text-tinta-suave hover:text-tinta">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
          ▸
        </span>
        {t.indicadores.verTabla}
      </summary>
      <table className="mt-1 w-full border-collapse text-left">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="border-b border-linea">
            {columnas.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={`folio py-1 font-normal ${i > 0 ? 'text-right' : ''}`}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={String(f[0])} className="border-b border-linea">
              {f.map((c, i) => (
                <td
                  key={`${f[0]}-${columnas[i]}`}
                  className={i > 0 ? 'py-1 text-right font-mono tabular-nums' : 'py-1'}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
