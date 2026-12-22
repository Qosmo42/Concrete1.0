import { join } from 'node:path';
import { crearLogger } from '@plataforma/shared';
import express from 'express';
import type { Contexto } from './contexto';
import { rutasDeAfiliados } from './rutas/afiliados';
import { rutasDeAvisos } from './rutas/avisos';
import { rutasDeBandeja } from './rutas/bandeja';
import { rutasDeConfiguracion } from './rutas/configuracion';
import { rutasDeDerivacion } from './rutas/derivacion';
import { rutasDeGraficos } from './rutas/graficos';
import { rutasDeIndicadores } from './rutas/indicadores';
import { rutasDeReportes } from './rutas/reportes';
import { rutasDeSesion, rutasDeSesionDeDesarrollo } from './rutas/sesion';
import { rutasDeSimulador } from './rutas/simulador';
import { rutasDeValidacion } from './rutas/validacion';

export function crearApp(ctx?: Contexto) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.get('/salud', (_pedido, respuesta) => {
    respuesta.json({ estado: 'ok' });
  });

  if (ctx) {
    const api = express.Router();
    api.use(rutasDeSesion(ctx));
    // Solo desarrollo y pruebas: ingreso sin contraseña y simulador de canales.
    if (ctx.entorno.NODE_ENV !== 'production') {
      api.use(rutasDeSesionDeDesarrollo(ctx));
      api.use(rutasDeSimulador(ctx));
    }
    api.use(rutasDeDerivacion(ctx));
    api.use(rutasDeValidacion(ctx));
    api.use(rutasDeAfiliados(ctx));
    api.use(rutasDeConfiguracion(ctx));
    api.use(rutasDeAvisos(ctx));
    api.use(rutasDeIndicadores(ctx));
    api.use(rutasDeReportes(ctx));
    api.use(rutasDeGraficos(ctx));
    // Va al final: exige sesión y rol de atención para todo lo que no respondieron las rutas de arriba.
    api.use(rutasDeBandeja(ctx));
    app.use('/api', api);
  }

  // Un solo contenedor: la misma API sirve el panel (`/`) y la página pública (`/v/:token`).
  if (ctx?.entorno.DIR_WEB && ctx.entorno.DIR_PUBLICA) {
    const web = ctx.entorno.DIR_WEB;
    const publica = ctx.entorno.DIR_PUBLICA;
    const larga = { maxAge: '1y', immutable: true, index: false } as const;
    app.use('/assets', express.static(join(web, 'assets'), larga));
    app.use('/alta-assets', express.static(join(publica, 'alta-assets'), larga));
    app.use(express.static(web, { index: false }));
    app.get('/v/{*token}', (_pedido, respuesta) => {
      respuesta.sendFile(join(publica, 'index.html'));
    });
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_pedido, respuesta) => {
      respuesta.sendFile(join(web, 'index.html'));
    });
  }

  // Los errores nunca devuelven detalles internos ni datos personales.
  app.use(
    (
      error: unknown,
      _pedido: express.Request,
      respuesta: express.Response,
      _siguiente: express.NextFunction,
    ) => {
      const dominio = error as { codigo?: string; message?: string; name?: string };
      if (dominio.name === 'ZodError') {
        respuesta
          .status(400)
          .json({ codigo: 'DATOS_INVALIDOS', mensaje: 'Revisá los datos enviados.' });
        return;
      }
      if (typeof dominio.codigo === 'string') {
        respuesta.status(409).json({
          codigo: dominio.codigo,
          mensaje: dominio.message ?? 'No se pudo completar la acción.',
        });
        return;
      }
      // Solo el tipo y el mensaje del error: nunca el cuerpo del pedido.
      crearLogger('api').error(
        { tipo: dominio.name, mensaje: dominio.message },
        'error no controlado',
      );
      respuesta
        .status(500)
        .json({ codigo: 'ERROR_INTERNO', mensaje: 'Algo salió mal. Probá de nuevo.' });
    },
  );
  return app;
}
