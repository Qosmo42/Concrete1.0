import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { Room } from '../models/Room.js';
import { Message } from '../models/Message.js';
import { SharedFile } from '../models/SharedFile.js';
import { WhiteboardDoc } from '../models/WhiteboardDoc.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptAtRest, encryptAtRest } from '../utils/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

export function isRoomModerator(room, userId) {
  if (!room || !userId) return false;
  const uid = userId.toString();
  if (room.hostId?.toString() === uid) return true;
  return Array.isArray(room.coHostIds) && room.coHostIds.some((id) => id.toString() === uid);
}

function formatRoomResponse(room, activePeersByRoom = {}, hostUser = null) {
  let summaryPoints = [];
  if (room.summaryEncrypted?.ciphertext) {
    try {
      summaryPoints = JSON.parse(decryptAtRest(room.summaryEncrypted) || '[]');
    } catch {
      summaryPoints = [];
    }
  }

  return {
    id: room._id.toString(),
    code: room.code,
    title: room.title,
    category: room.category,
    hostId: room.hostId?.toString(),
    hostName: hostUser?.name || undefined,
    coHostIds: Array.isArray(room.coHostIds) ? room.coHostIds.map((id) => id.toString()) : [],
    encryptionMode: room.encryptionMode,
    keyFingerprint: room.keyFingerprint,
    passphraseHint: room.passphraseHint,
    isLocked: room.isLocked,
    waitingRoomEnabled: Boolean(room.waitingRoomEnabled),
    hostControls: {
      allowParticipantMic: room.hostControls?.allowParticipantMic ?? true,
      allowParticipantCam: room.hostControls?.allowParticipantCam ?? true,
      allowScreenShare: room.hostControls?.allowScreenShare ?? true,
      allowWhiteboard: room.hostControls?.allowWhiteboard ?? true,
      allowChat: room.hostControls?.allowChat ?? true,
    },
    settings: room.settings,
    summaryPoints,
    scheduledLabel: room.scheduledLabel,
    activeParticipants: activePeersByRoom[room.code] || 0,
    updatedAt: room.updatedAt,
  };
}

export function createRoomsRouter(getActivePeersMap, io, getOnlineUserIds) {
  const router = express.Router();

  router.get('/analytics', requireAuth, async (_req, res, next) => {
    try {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const [
        totalMessages,
        messagesToday,
        messages7d,
        totalFiles,
        filesToday,
        totalRooms,
        meetingRoomsCount,
        totalUsers,
        encryptedMessages,
        encryptedFiles,
        e2eeRooms,
      ] = await Promise.all([
        Message.countDocuments(),
        Message.countDocuments({ createdAt: { $gte: startOfToday } }),
        Message.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
        SharedFile.countDocuments(),
        SharedFile.countDocuments({ createdAt: { $gte: startOfToday } }),
        Room.countDocuments(),
        Room.countDocuments({ category: 'meeting' }),
        User.countDocuments(),
        Message.countDocuments({ isEncrypted: true }),
        SharedFile.countDocuments({ isEncrypted: true }),
        Room.countDocuments({ encryptionMode: 'e2ee-aes-gcm' }),
      ]);

      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      const livePeers = Object.values(activePeersMap).reduce((sum, n) => sum + n, 0);
      const onlineUsers = getOnlineUserIds ? getOnlineUserIds().length : 0;

      res.json({
        totalMessages,
        messagesToday,
        messages7d,
        encryptedMessages,
        totalFiles,
        filesToday,
        encryptedFiles,
        totalRooms,
        meetingRoomsCount,
        totalUsers,
        onlineUsers,
        livePeers,
        encryptionRatePct:
          totalRooms > 0 ? Math.round((e2eeRooms / totalRooms) * 1000) / 10 : 100,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const rooms = await Room.find().sort({ updatedAt: -1 });
      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      res.json({
        rooms: rooms.map((r) => formatRoomResponse(r, activePeersMap)),
      });
    } catch (err) {
      next(err);
    }
  });

  const createRoomSchema = z.object({
    title: z.string().trim().min(2).max(100),
    code: z
      .string()
      .trim()
      .min(3)
      .max(24)
      .regex(/^[a-zA-Z0-9-]+$/)
      .optional(),
    category: z.enum(['meeting', 'team-chat']).optional(),
    encryptionMode: z.enum(['e2ee-aes-gcm', 'transport-tls']).optional(),
    passphraseHint: z.string().trim().max(100).optional(),
    waitingRoomEnabled: z.boolean().optional(),
  });

  router.post('/', requireAuth, async (req, res, next) => {
    try {
      const parsed = createRoomSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid room payload',
        });
      }

      const generatedCode =
        parsed.data.code?.toUpperCase() ||
        `${parsed.data.title
          .replace(/[^a-zA-Z0-9]/g, '')
          .slice(0, 6)
          .toUpperCase() || 'ROOM'}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const existing = await Room.findOne({ code: generatedCode });
      if (existing) {
        return res.status(409).json({ error: 'Room code already exists' });
      }

      const defaultSummary = encryptAtRest(
        JSON.stringify([
          `Room "${parsed.data.title}" created with WebRTC DTLS-SRTP + AES-256-GCM`,
          'Invite collaborators by sharing the room code and optional E2EE passphrase',
        ])
      );

      const room = await Room.create({
        code: generatedCode,
        title: parsed.data.title,
        category: parsed.data.category || 'meeting',
        hostId: req.user._id,
        encryptionMode: parsed.data.encryptionMode || 'e2ee-aes-gcm',
        passphraseHint: parsed.data.passphraseHint || '',
        waitingRoomEnabled: Boolean(parsed.data.waitingRoomEnabled),
        summaryEncrypted: defaultSummary,
        scheduledLabel: 'Just created · Live Collaboration',
      });

      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      const formatted = formatRoomResponse(room, activePeersMap, req.user);
      if (io) {
        io.emit('room-created', formatted);
      }
      res.status(201).json({ room: formatted });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:code', requireAuth, async (req, res, next) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await Room.findOne({ code });
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      const hostUser = await User.findById(room.hostId).select('name handle');
      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      res.json({ room: formatRoomResponse(room, activePeersMap, hostUser) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:code/settings', requireAuth, async (req, res, next) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await Room.findOne({ code });
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }

      const {
        noiseSuppression,
        videoStabilization,
        autoSubtitles,
        e2eeEnforced,
        keyFingerprint,
        isLocked,
        waitingRoomEnabled,
        hostControls,
        passphraseHint,
      } = req.body;

      const isMod = isRoomModerator(room, req.user._id);
      const isChangingHostPolicy =
        typeof isLocked === 'boolean' ||
        typeof waitingRoomEnabled === 'boolean' ||
        (hostControls && typeof hostControls === 'object');

      if (isChangingHostPolicy && !isMod) {
        return res
          .status(403)
          .json({ error: 'Only the meeting host or co-host can change host controls' });
      }

      if (typeof noiseSuppression === 'boolean') room.settings.noiseSuppression = noiseSuppression;
      if (typeof videoStabilization === 'boolean')
        room.settings.videoStabilization = videoStabilization;
      if (typeof autoSubtitles === 'boolean') room.settings.autoSubtitles = autoSubtitles;
      if (typeof e2eeEnforced === 'boolean') {
        room.settings.e2eeEnforced = e2eeEnforced;
        room.encryptionMode = e2eeEnforced ? 'e2ee-aes-gcm' : 'transport-tls';
      }
      if (typeof keyFingerprint === 'string') {
        room.keyFingerprint = keyFingerprint.slice(0, 64);
      }
      if (typeof isLocked === 'boolean') {
        room.isLocked = isLocked;
      }
      if (typeof waitingRoomEnabled === 'boolean') {
        room.waitingRoomEnabled = waitingRoomEnabled;
      }
      if (hostControls && typeof hostControls === 'object') {
        if (typeof hostControls.allowParticipantMic === 'boolean') {
          room.hostControls.allowParticipantMic = hostControls.allowParticipantMic;
        }
        if (typeof hostControls.allowParticipantCam === 'boolean') {
          room.hostControls.allowParticipantCam = hostControls.allowParticipantCam;
        }
        if (typeof hostControls.allowScreenShare === 'boolean') {
          room.hostControls.allowScreenShare = hostControls.allowScreenShare;
        }
        if (typeof hostControls.allowWhiteboard === 'boolean') {
          room.hostControls.allowWhiteboard = hostControls.allowWhiteboard;
        }
        if (typeof hostControls.allowChat === 'boolean') {
          room.hostControls.allowChat = hostControls.allowChat;
        }
      }
      if (typeof passphraseHint === 'string') {
        room.passphraseHint = passphraseHint.trim().slice(0, 100);
      }

      await room.save();
      const hostUser = await User.findById(room.hostId).select('name handle');
      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      const formatted = formatRoomResponse(room, activePeersMap, hostUser);

      if (io) {
        io.to(code).emit('room-settings-updated', {
          settings: formatted.settings,
          isLocked: formatted.isLocked,
          waitingRoomEnabled: formatted.waitingRoomEnabled,
          hostControls: formatted.hostControls,
          coHostIds: formatted.coHostIds,
        });
      }
      res.json({ room: formatted });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:code/summary', requireAuth, async (req, res, next) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await Room.findOne({ code });
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }

      const { points } = req.body;
      if (!Array.isArray(points)) {
        return res.status(400).json({ error: 'points must be an array of strings' });
      }
      const cleanPoints = points
        .filter((p) => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim().slice(0, 240))
        .slice(0, 12);

      room.summaryEncrypted = encryptAtRest(JSON.stringify(cleanPoints));
      await room.save();

      const activePeersMap = getActivePeersMap ? getActivePeersMap() : {};
      const formatted = formatRoomResponse(room, activePeersMap);
      if (io) {
        io.to(code).emit('room-settings-updated', {
          summaryPoints: formatted.summaryPoints,
        });
      }
      res.json({ room: formatted });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:code', requireAuth, async (req, res, next) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await Room.findOne({ code });
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      if (
        room.hostId.toString() !== req.user._id.toString() &&
        req.user.role !== 'admin'
      ) {
        return res.status(403).json({ error: 'Only the room host or admin can delete this room' });
      }

      const files = await SharedFile.find({ roomCode: code });
      for (const f of files) {
        const resolved = path.resolve(UPLOADS_DIR, path.basename(f.storedName));
        if (resolved.startsWith(UPLOADS_DIR) && fs.existsSync(resolved)) {
          await fs.promises.unlink(resolved).catch(() => {});
        }
      }

      await Promise.all([
        Message.deleteMany({ roomCode: code }),
        SharedFile.deleteMany({ roomCode: code }),
        WhiteboardDoc.deleteMany({ roomCode: code }),
        room.deleteOne(),
      ]);

      if (io) {
        io.emit('room-deleted', { code });
      }
      res.json({ ok: true, code });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
