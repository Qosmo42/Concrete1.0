import express from 'express';
import { z } from 'zod';
import { Message } from '../models/Message.js';
import { Room } from '../models/Room.js';
import { requireAuth } from '../middleware/auth.js';
import { isRoomModerator } from './rooms.js';

const createMessageSchema = z.object({
  isEncrypted: z.boolean().optional().default(false),
  ciphertext: z.string().max(16000).optional().default(''),
  iv: z.string().max(256).optional().default(''),
  keyFingerprint: z.string().max(128).optional().default(''),
  plaintext: z.string().max(4000).optional().default(''),
});

function serializeMessage(m) {
  return {
    id: m._id.toString(),
    roomCode: m.roomCode,
    senderId: m.senderId.toString(),
    senderName: m.senderName,
    senderHandle: m.senderHandle,
    senderColor: m.senderColor,
    isEncrypted: m.isEncrypted,
    ciphertext: m.ciphertext,
    iv: m.iv,
    keyFingerprint: m.keyFingerprint,
    plaintext: m.plaintext,
    type: m.type,
    file: m.fileRef
      ? {
          id: m.fileRef._id.toString(),
          originalName: m.fileRef.originalName,
          mimeType: m.fileRef.mimeType,
          size: m.fileRef.size,
          isEncrypted: m.fileRef.isEncrypted,
          iv: m.fileRef.iv,
          keyFingerprint: m.fileRef.keyFingerprint,
          sha256: m.fileRef.sha256,
        }
      : null,
    createdAt: m.createdAt,
  };
}

export function createMessagesRouter(io) {
  const router = express.Router();

  router.get('/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const limit = Math.min(Number(req.query.limit || 120), 250);
      const messages = await Message.find({ roomCode })
        .sort({ createdAt: 1 })
        .limit(limit)
        .populate('fileRef');

      res.json({
        messages: messages.map(serializeMessage),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: roomCode });
      if (
        roomDoc &&
        roomDoc.hostControls?.allowChat === false &&
        !isRoomModerator(roomDoc, req.user._id)
      ) {
        return res.status(403).json({ error: 'Chat is paused by the meeting host' });
      }
      const parsed = createMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid message payload',
        });
      }

      const { isEncrypted, ciphertext, iv, keyFingerprint, plaintext } = parsed.data;
      if (isEncrypted && (!ciphertext || !iv)) {
        return res.status(400).json({
          error: 'Encrypted messages require both ciphertext and iv',
        });
      }
      if (!isEncrypted && !plaintext.trim()) {
        return res.status(400).json({ error: 'Message text cannot be empty' });
      }

      const msg = await Message.create({
        roomCode,
        senderId: req.user._id,
        senderName: req.user.name,
        senderHandle: req.user.handle,
        senderColor: req.user.avatarColor,
        isEncrypted,
        ciphertext: isEncrypted ? ciphertext : '',
        iv: isEncrypted ? iv : '',
        keyFingerprint,
        plaintext: isEncrypted ? '' : plaintext.trim(),
        type: 'text',
      });

      const dto = serializeMessage(msg);
      if (io) {
        io.to(roomCode).emit('chat-message', dto);
      }
      res.status(201).json({ message: dto });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireAuth, async (req, res, next) => {
    try {
      const msg = await Message.findById(req.params.id);
      if (!msg) {
        return res.status(404).json({ error: 'Message not found' });
      }
      if (
        msg.senderId.toString() !== req.user._id.toString() &&
        req.user.role !== 'admin'
      ) {
        return res.status(403).json({ error: 'Only the sender or admin can delete a message' });
      }
      const { roomCode } = msg;
      await msg.deleteOne();
      if (io) {
        io.to(roomCode).emit('message-deleted', { id: req.params.id, roomCode });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
