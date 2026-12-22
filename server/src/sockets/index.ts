import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { User } from '../models/User';
import { Project } from '../models/Project';
import { Workspace } from '../models/Workspace';
import { setIO } from './io';
import { createAdapter } from '@socket.io/redis-adapter';
import { redis } from '../config/redis';

function parseCookies(header = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

type Ack = (res: { ok: boolean; error?: string }) => void;

export function initSocket(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
  });

  // 1. Authenticate every connection using the same JWT cookie as the REST API
  io.use(async (socket, next) => {
    try {
      const token = parseCookies(socket.handshake.headers.cookie).token;
      if (!token) return next(new Error('Not authenticated'));

      const payload = jwt.verify(token, env.jwtSecret) as { id: string };
      const user = await User.findById(payload.id);
      if (!user) return next(new Error('User not found'));

      socket.data.user = { id: user.id, name: user.name };
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });
   // lets the worker process (and other API instances) emit to rooms through Redis
  const pub = redis.duplicate();
  const sub = redis.duplicate();
  pub.on('error', (e) => console.error('Adapter pub error:', e.message));
  sub.on('error', (e) => console.error('Adapter sub error:', e.message));
  io.adapter(createAdapter(pub, sub));
  io.on('connection', (socket) => {
    const userId: string = socket.data.user.id;

    // personal room, used for notifications in Part 5
    socket.join(`user:${userId}`);

    // 2. Join a project room, only if the user belongs to its workspace
    socket.on('project:join', async (projectId: string, ack?: Ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => {};
      try {
        if (!mongoose.isValidObjectId(projectId)) throw new Error('Invalid project id');

        const project = await Project.findById(projectId);
        if (!project) throw new Error('Project not found');

        const workspace = await Workspace.findById(project.workspace);
        const isMember = workspace?.members.some((m) => m.user.toString() === userId);
        if (!isMember) throw new Error('Forbidden');

        await socket.join(`project:${projectId}`);
        reply({ ok: true });
      } catch (err: any) {
        reply({ ok: false, error: err.message });
      }
    });

    socket.on('project:leave', (projectId: string) => {
      socket.leave(`project:${projectId}`);
    });
  });

  setIO(io);
  return io;
}