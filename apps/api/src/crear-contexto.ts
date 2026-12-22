import { createServer } from 'node:http';
import { crearAdaptadorFalso } from '@plataforma/channels';
import { crearAcceso, crearCifrador } from '@plataforma/db';
import { CANALES, crearLogger, type Entorno } from '@plataforma/shared';
import nodemailer from 'nodemailer';
import { Server } from 'socket.io';
import { crearApp } from './app';
import type { Contexto } from './contexto';
import { leerCookie } from './sesion';

export function crearContexto(entorno: Entorno, emitirInicial?: Contexto['emitir']): Contexto {
  const url = entorno.APP_DATABASE_URL;
  if (!url || !entorno.CLAVE_CIFRADO || !entorno.CLAVE_HASH) {
    throw new Error('Faltan APP_DATABASE_URL, CLAVE_CIFRADO o CLAVE_HASH');
  }
  const transporte = nodemailer.createTransport({
    host: entorno.SMTP_HOST,
    port: entorno.SMTP_PORT,
  });
  const adaptadores = Object.fromEntries(
    CANALES.map((c) => [c, crearAdaptadorFalso(c)]),
  ) as Contexto['adaptadores'];
  return {
    entorno,
    acceso: crearAcceso(url),
    cifrador: crearCifrador(entorno.CLAVE_CIFRADO, entorno.CLAVE_HASH),
    adaptadores,
    emitir: emitirInicial ?? (() => undefined),
    correo: async ({ para, asunto, texto }) => {
      await transporte.sendMail({
        from: `${entorno.APP_NAME} <no-responder@localhost>`,
        to: para,
        subject: asunto,
        text: texto,
      });
    },
    ahora: () => new Date(),
  };
}

// Servidor HTTP con Socket.IO: cada sesión entra a la sala de su organización.
export function crearServidor(ctx: Contexto) {
  const logger = crearLogger('api');
  const http = createServer(crearApp(ctx));
  const io = new Server(http, {
    cors: { origin: [ctx.entorno.WEB_URL], credentials: true },
    path: '/socket.io',
  });
  io.use((socket, siguiente) => {
    const sesion = leerCookie(
      socket.handshake.headers.cookie,
      ctx.entorno.SESSION_SECRET,
      ctx.ahora(),
    );
    if (!sesion) {
      siguiente(new Error('SIN_SESION'));
      return;
    }
    socket.data.orgId = sesion.orgId;
    siguiente();
  });
  io.on('connection', (socket) => {
    void socket.join(`org:${socket.data.orgId as string}`);
  });
  ctx.emitir = (orgId, evento, datos) => {
    io.to(`org:${orgId}`).emit(evento, datos);
  };
  logger.debug('socket.io listo');
  return { http, io };
}
