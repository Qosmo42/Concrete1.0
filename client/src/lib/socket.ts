import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

let socket: Socket | null = null;

// One shared connection. The Vite proxy forwards /socket.io and the auth cookie.
export function getSocket(): Socket {
  if (!socket) socket = io({ withCredentials: true });
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}