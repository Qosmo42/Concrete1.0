import { Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { verifyAccessToken } from "../utils/jwt";

export function initSockets(httpServer: HttpServer) {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.corsOrigin,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token
        : null;
    if (!token) {
      return next(new Error("Authentication required"));
    }
    try {
      const payload = verifyAccessToken(token);
      socket.data.user = {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      return next();
    } catch {
      return next(new Error("Invalid token"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as { id: string; email: string; role: string };

    socket.on("chat:join", (payload: { roomId?: string }) => {
      if (payload?.roomId) {
        socket.join(payload.roomId);
      }
    });

    socket.on("chat:leave", (payload: { roomId?: string }) => {
      if (payload?.roomId) {
        socket.leave(payload.roomId);
      }
    });

    socket.on(
      "chat:message",
      async (payload: { roomId?: string; content?: string }) => {
        const roomId = payload?.roomId?.trim();
        const content = payload?.content?.trim();
        if (!roomId || !content) return;

        try {
          const saved = await prisma.message.create({
            data: { roomId, senderId: user.id, content },
            include: {
              sender: {
                select: { id: true, name: true, role: true, avatarUrl: true },
              },
            },
          });
          io.to(roomId).emit("chat:message", saved);
        } catch (err) {
          console.error("Socket chat:message error:", err);
        }
      }
    );

    socket.on(
      "chat:typing",
      (payload: { roomId?: string; isTyping?: boolean; name?: string }) => {
        if (!payload?.roomId) return;
        socket.to(payload.roomId).emit("chat:typing", {
          roomId: payload.roomId,
          userId: user.id,
          name: payload.name ?? user.email,
          isTyping: Boolean(payload.isTyping),
        });
      }
    );
  });

  return io;
}
