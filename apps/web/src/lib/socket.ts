import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function conectarSocket(): Socket {
  socket ??= io({ path: '/socket.io', withCredentials: true });
  return socket;
}

export function desconectarSocket() {
  socket?.disconnect();
  socket = null;
}
