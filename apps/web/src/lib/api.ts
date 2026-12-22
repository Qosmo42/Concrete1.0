export class ErrorDeApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export async function api<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown } = {},
): Promise<T> {
  const respuesta = await fetch(`/api${ruta}`, {
    method: opciones.metodo ?? (opciones.cuerpo === undefined ? 'GET' : 'POST'),
    credentials: 'same-origin',
    headers: opciones.cuerpo === undefined ? undefined : { 'content-type': 'application/json' },
    body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
  });
  const texto = await respuesta.text();
  const json = texto ? (JSON.parse(texto) as unknown) : null;
  if (!respuesta.ok) {
    const e = (json ?? {}) as { codigo?: string; mensaje?: string };
    throw new ErrorDeApi(
      respuesta.status,
      e.codigo ?? 'ERROR',
      e.mensaje ?? 'No se pudo completar la acción.',
    );
  }
  return json as T;
}
