import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { HttpError, validate } from '../middleware/error.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { credentialsSchema, registerSchema, changePasswordSchema } from '../schemas.js';
import { createDefaultCategories } from '../db/helpers.js';
import { DEMO_USERNAME } from '../db/seed.js';

const publicUser = (u) => ({ id: u.id, username: u.username, nickname: u.nickname, created_at: u.created_at });

export function authRouter(db) {
  const r = Router();

  // 防暴力破解：同一 IP 每分钟最多尝试 N 次登录/注册
  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.loginRateLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: '尝试过于频繁，请 1 分钟后再试' } },
  });

  r.post('/register', authLimiter, validate(registerSchema), (req, res, next) => {
    const { username, password, nickname } = req.valid.body;
    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) return next(new HttpError(409, 'USERNAME_TAKEN', '用户名已被占用'));
    const hash = bcrypt.hashSync(password, 10);
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (username, password_hash, nickname) VALUES (?, ?, ?)')
      .run(username, hash, nickname || username);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(lastInsertRowid));
    createDefaultCategories(db, user.id);
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  });

  r.post('/login', authLimiter, validate(credentialsSchema), (req, res, next) => {
    const { username, password } = req.valid.body;
    // 参数化查询：用户输入永远不会被拼接进 SQL
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return next(new HttpError(401, 'INVALID_CREDENTIALS', '用户名或密码错误'));
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  r.get('/me', requireAuth, (req, res, next) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    if (!user) return next(new HttpError(401, 'UNAUTHORIZED', '用户不存在'));
    res.json({ user: publicUser(user) });
  });

  r.put('/password', requireAuth, validate(changePasswordSchema), (req, res, next) => {
    const { oldPassword, newPassword } = req.valid.body;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    if (!user || !bcrypt.compareSync(oldPassword, user.password_hash)) {
      return next(new HttpError(400, 'WRONG_PASSWORD', '原密码不正确'));
    }
    if (user.username === DEMO_USERNAME) {
      return next(new HttpError(403, 'DEMO_READONLY', '演示账号不允许修改密码'));
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), user.id);
    res.json({ ok: true });
  });

  return r;
}
