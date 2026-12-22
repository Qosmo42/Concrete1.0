import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SharedFile } from '../models/SharedFile.js';
import { Message } from '../models/Message.js';
import { requireAuth } from '../middleware/auth.js';
import { sha256Hex } from '../utils/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, _file, cb) => {
    const safeRandom = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.bin`;
    cb(null, safeRandom);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB limit
});

export function createFilesRouter(io) {
  const router = express.Router();

  router.get('/room/:roomCode', requireAuth, async (req, res, next) => {
    try {
      const roomCode = req.params.roomCode.toUpperCase();
      const files = await SharedFile.find({ roomCode }).sort({ createdAt: -1 }).limit(100);
      res.json({
        files: files.map((f) => ({
          id: f._id.toString(),
          roomCode: f.roomCode,
          uploaderId: f.uploaderId.toString(),
          uploaderName: f.uploaderName,
          originalName: f.originalName,
          mimeType: f.mimeType,
          size: f.size,
          isEncrypted: f.isEncrypted,
          iv: f.iv,
          keyFingerprint: f.keyFingerprint,
          sha256: f.sha256,
          createdAt: f.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/all', requireAuth, async (_req, res, next) => {
    try {
      const files = await SharedFile.find().sort({ createdAt: -1 }).limit(100);
      res.json({
        files: files.map((f) => ({
          id: f._id.toString(),
          roomCode: f.roomCode,
          uploaderId: f.uploaderId.toString(),
          uploaderName: f.uploaderName,
          originalName: f.originalName,
          mimeType: f.mimeType,
          size: f.size,
          isEncrypted: f.isEncrypted,
          iv: f.iv,
          keyFingerprint: f.keyFingerprint,
          sha256: f.sha256,
          createdAt: f.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/upload', requireAuth, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const roomCode = (req.body.roomCode || 'REBRAND-01').toUpperCase();
      const originalName = path.basename(req.body.originalName || req.file.originalname || 'file.bin');
      const mimeType = req.body.originalMimeType || req.file.mimetype || 'application/octet-stream';
      const originalSize = Number(req.body.originalSize || req.file.size);
      const isEncrypted = req.body.isEncrypted === 'true';
      const iv = req.body.iv || '';
      const keyFingerprint = req.body.keyFingerprint || '';

      const fileBuf = await fs.promises.readFile(req.file.path);
      const sha256 = sha256Hex(fileBuf);

      const saved = await SharedFile.create({
        roomCode,
        uploaderId: req.user._id,
        uploaderName: req.user.name,
        originalName,
        mimeType,
        size: originalSize,
        storedName: req.file.filename,
        isEncrypted,
        iv,
        keyFingerprint,
        sha256,
      });

      const fileDTO = {
        id: saved._id.toString(),
        roomCode: saved.roomCode,
        uploaderId: saved.uploaderId.toString(),
        uploaderName: saved.uploaderName,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        size: saved.size,
        isEncrypted: saved.isEncrypted,
        iv: saved.iv,
        keyFingerprint: saved.keyFingerprint,
        sha256: saved.sha256,
        createdAt: saved.createdAt,
      };

      const msg = await Message.create({
        roomCode,
        senderId: req.user._id,
        senderName: req.user.name,
        senderHandle: req.user.handle,
        senderColor: req.user.avatarColor,
        isEncrypted: false,
        plaintext: `Shared ${isEncrypted ? 'AES-256-GCM encrypted ' : ''}file: ${originalName}`,
        type: 'file',
        fileRef: saved._id,
      });

      if (io) {
        io.to(roomCode).emit('file-shared', fileDTO);
        io.to(roomCode).emit('chat-message', {
          id: msg._id.toString(),
          roomCode: msg.roomCode,
          senderId: req.user._id.toString(),
          senderName: req.user.name,
          senderHandle: req.user.handle,
          senderColor: req.user.avatarColor,
          isEncrypted: false,
          plaintext: msg.plaintext,
          type: 'file',
          file: fileDTO,
          createdAt: msg.createdAt,
        });
      }

      res.status(201).json({ file: fileDTO });
    } catch (err) {
      next(err);
    }
  });

  router.get('/download/:id', requireAuth, async (req, res, next) => {
    try {
      const fileDoc = await SharedFile.findById(req.params.id);
      if (!fileDoc) {
        return res.status(404).json({ error: 'File not found' });
      }

      const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(fileDoc.storedName));
      if (!resolvedPath.startsWith(UPLOADS_DIR) || !fs.existsSync(resolvedPath)) {
        return res.status(404).json({ error: 'Stored file payload missing on disk' });
      }

      res.setHeader('X-File-Encrypted', fileDoc.isEncrypted ? 'true' : 'false');
      res.setHeader('X-File-IV', fileDoc.iv || '');
      res.setHeader('X-File-Fingerprint', fileDoc.keyFingerprint || '');
      res.setHeader('X-File-Name', encodeURIComponent(fileDoc.originalName));
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileDoc.originalName.replace(/"/g, '')}"`
      );

      fs.createReadStream(resolvedPath).pipe(res);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireAuth, async (req, res, next) => {
    try {
      const fileDoc = await SharedFile.findById(req.params.id);
      if (!fileDoc) {
        return res.status(404).json({ error: 'File not found' });
      }
      if (
        fileDoc.uploaderId.toString() !== req.user._id.toString() &&
        req.user.role !== 'admin'
      ) {
        return res.status(403).json({ error: 'Only uploader or workspace admin can delete files' });
      }
      const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(fileDoc.storedName));
      if (resolvedPath.startsWith(UPLOADS_DIR) && fs.existsSync(resolvedPath)) {
        await fs.promises.unlink(resolvedPath);
      }
      await fileDoc.deleteOne();
      if (io) {
        io.to(fileDoc.roomCode).emit('file-deleted', { id: req.params.id });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
