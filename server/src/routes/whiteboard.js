import express from 'express';
import { WhiteboardDoc } from '../models/WhiteboardDoc.js';
import { Room } from '../models/Room.js';
import { requireAuth } from '../middleware/auth.js';
import { isRoomModerator } from './rooms.js';

export function createWhiteboardRouter(io) {
  const router = express.Router();

  router.get('/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const doc = await WhiteboardDoc.findOne({ roomCode });
      res.json({ elements: doc ? doc.elements : [] });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: roomCode });
      if (
        roomDoc &&
        roomDoc.hostControls?.allowWhiteboard === false &&
        !isRoomModerator(roomDoc, req.user._id)
      ) {
        return res.status(403).json({ error: 'Whiteboard editing is locked by the host' });
      }
      const { elements } = req.body;
      if (!Array.isArray(elements)) {
        return res.status(400).json({ error: 'elements must be an array' });
      }
      const bounded = elements.slice(-500);
      const doc = await WhiteboardDoc.findOneAndUpdate(
        { roomCode },
        { elements: bounded, updatedBy: req.user._id },
        { new: true, upsert: true }
      );
      if (io) {
        io.to(roomCode).emit('whiteboard-synced', { elements: doc.elements });
      }
      res.json({ elements: doc.elements });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: roomCode });
      if (
        roomDoc &&
        roomDoc.hostControls?.allowWhiteboard === false &&
        !isRoomModerator(roomDoc, req.user._id)
      ) {
        return res.status(403).json({ error: 'Whiteboard clearing is locked by the host' });
      }
      await WhiteboardDoc.findOneAndUpdate(
        { roomCode },
        { elements: [], updatedBy: req.user._id },
        { upsert: true }
      );
      if (io) {
        io.to(roomCode).emit('whiteboard-cleared');
      }
      res.json({ ok: true, elements: [] });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
