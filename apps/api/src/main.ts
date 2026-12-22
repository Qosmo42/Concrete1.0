import { crearAccesoPlataforma } from '@plataforma/db/plataforma';
import { cargarEntorno, crearLogger } from '@plataforma/shared';
import { iniciarTareas } from '@plataforma/worker';
import { verificarArranque } from './arranque';
import { crearContexto, crearServidor } from './crear-contexto';

const entorno = cargarEntorno();
verificarArranque(entorno);
const logger = crearLogger('api');

const ctx = crearContexto(entorno);
const { http } = crearServidor(ctx);
http.listen(entorno.API_PORT, () => {
  logger.info({ puerto: entorno.API_PORT }, 'api escuchando');
});

// Vencimientos, cierres y avisos a áreas corren en este mismo proceso (sin worker ni Valkey).
if (entorno.PLATAFORMA_DATABASE_URL) {
  iniciarTareas(
    { acceso: ctx.acceso, ahora: ctx.ahora, correo: ctx.correo, urlPanel: entorno.WEB_URL },
    crearAccesoPlataforma(entorno.PLATAFORMA_DATABASE_URL),
    logger,
  );
}
