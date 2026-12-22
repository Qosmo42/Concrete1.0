import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  signToken,
} from '../middleware/auth.js';
import { authLimiter } from '../middleware/security.js';

const AVATAR_COLORS = ['#2563EB', '#0F172A', '#7C3AED', '#059669', '#EA580C', '#DB2777'];

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  handle: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Handle may only contain letters, numbers, ., _, -')
    .optional(),
  password: z.string().min(6).max(128),
  title: z.string().trim().max(60).optional(),
  ecdhPublicKey: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
  ecdhPublicKey: z.string().optional(),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  title: z.string().trim().min(1).max(60).optional(),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export function createAuthRouter(getOnlineUserIds) {
  const router = express.Router();

  router.post('/register', authLimiter, async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid registration data',
        });
      }

      const { name, email, password, title, ecdhPublicKey } = parsed.data;
      const baseHandle =
        parsed.data.handle?.toLowerCase() ||
        email
          .split('@')[0]
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '');

      const existing = await User.findOne({ $or: [{ email }, { handle: baseHandle }] });
      if (existing) {
        return res.status(409).json({
          error:
            existing.email === email
              ? 'An account with this email already exists'
              : 'That @handle is already taken',
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

      const user = await User.create({
        name,
        email,
        handle: baseHandle,
        passwordHash,
        title: title || 'Collaborator',
        avatarColor,
        ecdhPublicKey: ecdhPublicKey || '',
      });

      const token = signToken(user);
      setAuthCookie(res, token);

      res.status(201).json({
        user: user.toSafeJSON(),
        token,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid email and password are required' });
      }

      const { email, password, ecdhPublicKey } = parsed.data;
      const user = await User.findOne({ email }).select('+passwordHash');
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      if (ecdhPublicKey) {
        user.ecdhPublicKey = ecdhPublicKey;
      }
      user.lastSeen = new Date();
      await user.save();

      const token = signToken(user);
      setAuthCookie(res, token);

      res.json({
        user: user.toSafeJSON(),
        token,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, async (req, res) => {
    res.json({ user: req.user.toSafeJSON(), token: req.token });
  });

  router.patch('/me', requireAuth, async (req, res, next) => {
    try {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid profile update',
        });
      }
      if (parsed.data.name) req.user.name = parsed.data.name;
      if (parsed.data.title) req.user.title = parsed.data.title;
      if (parsed.data.avatarColor) req.user.avatarColor = parsed.data.avatarColor;
      await req.user.save();
      res.json({ user: req.user.toSafeJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/me/public-key', requireAuth, async (req, res, next) => {
    try {
      const { ecdhPublicKey } = req.body;
      if (typeof ecdhPublicKey !== 'string' || ecdhPublicKey.length > 4096) {
        return res.status(400).json({ error: 'Invalid ECDH public key payload' });
      }
      req.user.ecdhPublicKey = ecdhPublicKey;
      await req.user.save();
      res.json({ user: req.user.toSafeJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/contacts', requireAuth, async (_req, res, next) => {
    try {
      const users = await User.find().sort({ name: 1 });
      const onlineSet = new Set(getOnlineUserIds ? getOnlineUserIds() : []);
      res.json({
        contacts: users.map((u) => ({
          ...u.toSafeJSON(),
          online: onlineSet.has(u._id.toString()),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
