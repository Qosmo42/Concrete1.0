import { construirTema, type ModoTema, type Tema } from '@plataforma/shared';

export type MarcaOrganizacion = {
  nombre: string;
  slug: string;
  nombreProducto: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  colorPrincipal: string;
  colorAcento: string;
  etiquetasUi: Record<string, string>;
  zonaHoraria: string;
};

export type PreferenciaModo = 'sistema' | 'claro' | 'oscuro';
const CLAVE = 'modo-tema';

export const leerPreferencia = (): PreferenciaModo => {
  const v = localStorage.getItem(CLAVE);
  return v === 'claro' || v === 'oscuro' ? v : 'claro';
};

export const modoEfectivo = (pref: PreferenciaModo = leerPreferencia()): ModoTema =>
  pref === 'sistema'
    ? matchMedia('(prefers-color-scheme: dark)').matches
      ? 'oscuro'
      : 'claro'
    : pref;

export function aplicarTema(
  tema: Tema,
  modo: ModoTema,
  destino: HTMLElement = document.documentElement,
) {
  destino.dataset.tema = modo;
  for (const [clave, valor] of Object.entries(tema)) destino.style.setProperty(clave, valor);
}

let marcaActual: Pick<MarcaOrganizacion, 'colorPrincipal' | 'colorAcento'> | null = null;

export function aplicarMarca(marca: MarcaOrganizacion) {
  marcaActual = marca;
  aplicarTema(construirTema(marca, modoEfectivo()), modoEfectivo());
  document.title = marca.nombreProducto;
  const icono = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icono) icono.href = marca.faviconUrl ?? marca.logoUrl ?? 'data:,';
}

export function cambiarPreferencia(pref: PreferenciaModo) {
  if (pref === 'sistema') localStorage.removeItem(CLAVE);
  else localStorage.setItem(CLAVE, pref);
  const modo = modoEfectivo(pref);
  const marca = marcaActual ?? { colorPrincipal: '#334155', colorAcento: '#0369a1' };
  aplicarTema(construirTema(marca, modo), modo);
}

// Antes de que cargue la sesión (ingreso, temas) se usa el neutro en el modo preferido.
export function aplicarNeutro() {
  aplicarTema(
    construirTema({ colorPrincipal: '#334155', colorAcento: '#0369a1' }, modoEfectivo()),
    modoEfectivo(),
  );
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (leerPreferencia() === 'sistema') cambiarPreferencia('sistema');
});
