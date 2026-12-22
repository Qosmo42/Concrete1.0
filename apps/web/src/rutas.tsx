import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { Estructura } from './componentes/estructura';
import { Afiliados } from './pantallas/afiliados';
import { PanelArea } from './pantallas/area';
import { Avisos } from './pantallas/avisos';
import { Bandeja } from './pantallas/bandeja';
import { ComponentesDev } from './pantallas/componentes-dev';
import { Configuracion } from './pantallas/configuracion';
import { Indicadores } from './pantallas/indicadores';
import { Ingreso } from './pantallas/ingreso';
import { Portada } from './pantallas/portada';
import { Simulador } from './pantallas/simulador';
import { Temas } from './pantallas/temas';

const raiz = createRootRoute({ component: Outlet });

const portada = createRoute({ getParentRoute: () => raiz, path: '/', component: Portada });
const ingreso = createRoute({ getParentRoute: () => raiz, path: '/ingreso', component: Ingreso });
const simulador = createRoute({
  getParentRoute: () => raiz,
  path: '/dev/simulador',
  component: Simulador,
});
const componentesDev = createRoute({
  getParentRoute: () => raiz,
  path: '/dev/componentes',
  component: ComponentesDev,
});
const temas = createRoute({ getParentRoute: () => raiz, path: '/dev/temas', component: Temas });

const panel = createRoute({ getParentRoute: () => raiz, id: 'panel', component: Estructura });
const area = createRoute({ getParentRoute: () => panel, path: '/area', component: PanelArea });
const bandeja = createRoute({ getParentRoute: () => panel, path: '/bandeja', component: Bandeja });
const afiliados = createRoute({
  getParentRoute: () => panel,
  path: '/afiliados',
  component: Afiliados,
});
// Rutas hijas sin pantalla propia: la pantalla padre sigue montada al abrir o cerrar un detalle
// (no se destruye la lista, ni el scroll, y el cajón puede animar su cierre).
const afiliado = createRoute({
  getParentRoute: () => afiliados,
  path: '$id',
  component: () => null,
});
const avisos = createRoute({ getParentRoute: () => panel, path: '/avisos', component: Avisos });
const indicadores = createRoute({
  getParentRoute: () => panel,
  path: '/indicadores',
  component: Indicadores,
});
const configuracion = createRoute({
  getParentRoute: () => panel,
  path: '/configuracion',
  component: Configuracion,
});
const conversacion = createRoute({
  getParentRoute: () => bandeja,
  path: '$id',
  component: () => null,
});

const arbol = raiz.addChildren([
  portada,
  ingreso,
  simulador,
  temas,
  componentesDev,
  panel.addChildren([
    area,
    bandeja.addChildren([conversacion]),
    afiliados.addChildren([afiliado]),
    avisos,
    indicadores,
    configuracion,
  ]),
]);

export const router = createRouter({ routeTree: arbol });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
