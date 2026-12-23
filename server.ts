import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, hashSecret, verifySecret, generateId, generateTransactionCode } from './server/db.ts';
import { evaluateTransactionRisk } from './server/riskEngine.ts';
import { generateRiskExplanationWithAI, parseVoiceCommandWithAI } from './server/ai.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Simple in-memory sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    next();
  };
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(userId: string, role: 'user' | 'admin' = 'user'): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, userId, role, expiresAt, new Date().toISOString());
  return token;
}

interface AuthedRequest extends Request {
  userId?: string;
  sessionRole?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = auth.slice(7).trim();
  if (!token) return res.status(401).json({ error: 'Invalid session token.' });

  const row = db
    .prepare('SELECT user_id, role, expires_at FROM sessions WHERE token_hash = ?')
    .get(hashToken(token)) as { user_id: string; role: string; expires_at: number } | undefined;

  if (!row || row.expires_at < Date.now()) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }

  req.userId = row.user_id;
  req.sessionRole = row.role;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  const token = auth.slice(7).trim();
  const row = db
    .prepare('SELECT user_id, role, expires_at FROM sessions WHERE token_hash = ?')
    .get(hashToken(token)) as { user_id: string; role: string; expires_at: number } | undefined;

  if (!row || row.expires_at < Date.now() || row.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access denied.' });
  }
  req.userId = row.user_id;
  req.sessionRole = row.role;
  next();
}

function getSafeUser(userId: string) {
  const user = db
    .prepare(
      `SELECT u.id, u.full_name, u.mobile, u.email, u.pin_length, u.avatar_url, u.role, u.failed_pin_attempts, u.pin_locked_until, u.created_at,
              w.balance, w.currency, w.wallet_code
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;
  if (!user) return null;
  const settings = db
    .prepare('SELECT * FROM user_settings WHERE user_id = ?')
    .get(userId) as Record<string, unknown> | undefined;
  return { user, settings: settings || null };
}

function writeAudit(actorId: string | null, action: string, details: string) {
  db.prepare(
    'INSERT INTO audit_logs (id, actor_id, action, details, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(generateId('aud'), actorId, action, details, new Date().toISOString());
}

function notify(userId: string, type: string, title: string, message: string, relatedTxId?: string | null) {
  db.prepare(
    'INSERT INTO notifications (id, user_id, type, title, message, is_read, related_tx_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
  ).run(generateId('ntf'), userId, type, title, message, relatedTxId || null, new Date().toISOString());
}

// ---------- HEALTH ----------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'AccessiblePay AI', database: 'sqlite' });
});

// ---------- AUTH ----------
app.post('/api/auth/register', rateLimit(20, 60_000), (req, res) => {
  try {
    const { fullName, mobile, email, password, pin, language = 'en' } = req.body || {};
    const cleanName = String(fullName || '').trim();
    const cleanMobile = String(mobile || '').replace(/\D/g, '');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanPin = String(pin || '').replace(/\D/g, '');

    if (cleanName.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
    if (cleanMobile.length !== 10) return res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (cleanPass.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    if (cleanPin.length !== 4 && cleanPin.length !== 6) {
      return res.status(400).json({ error: 'Payment PIN must be 4 or 6 digits.' });
    }

    const exists = db
      .prepare('SELECT id FROM users WHERE mobile = ? OR email = ?')
      .get(cleanMobile, cleanEmail);
    if (exists) {
      return res.status(409).json({ error: 'A user with this mobile number or email already exists.' });
    }

    const userId = generateId('usr');
    const now = new Date().toISOString();
    const walletCode = `APAY-${cleanMobile.slice(-4)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO users (id, full_name, mobile, email, password_hash, pin_hash, pin_length, avatar_url, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', 'user', ?)`
      ).run(userId, cleanName, cleanMobile, cleanEmail, hashSecret(cleanPass), hashSecret(cleanPin), cleanPin.length, now);

      db.prepare(
        'INSERT INTO wallets (user_id, balance, currency, wallet_code, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(userId, 10000, 'INR', walletCode, now);

      db.prepare(
        'INSERT INTO user_settings (user_id, language, theme, updated_at) VALUES (?, ?, ?, ?)'
      ).run(userId, String(language).slice(0, 5), 'light', now);

      notify(
        userId,
        'security_alert',
        'Welcome to AccessiblePay AI',
        'Your demo wallet has been credited with ₹10,000.00 sandbox funds for testing transfers and AI risk checks.'
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    const token = createSession(userId, 'user');
    writeAudit(userId, 'USER_REGISTER', `Registered mobile ${cleanMobile}`);
    res.status(201).json({ token, ...getSafeUser(userId) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Could not complete registration.' });
  }
});

app.post('/api/auth/login', rateLimit(25, 60_000), (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();
    const cleanMobile = cleanId.replace(/\D/g, '');
    const cleanPass = String(password || '');

    if (!cleanId || !cleanPass) {
      return res.status(400).json({ error: 'Please enter your mobile number (or email) and password.' });
    }

    const row = db
      .prepare('SELECT id, password_hash, role, full_name FROM users WHERE mobile = ? OR LOWER(email) = ?')
      .get(cleanMobile || cleanId, cleanId) as { id: string; password_hash: string; role: string; full_name: string } | undefined;

    if (!row || !verifySecret(cleanPass, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
    }

    const token = createSession(row.id, 'user');
    notify(row.id, 'login', 'New Sign-In Detected', `Signed into your AccessiblePay AI demo wallet at ${new Date().toLocaleTimeString('en-IN')}.`);
    writeAudit(row.id, 'USER_LOGIN', `User signed in`);
    res.json({ token, ...getSafeUser(row.id) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.slice(7).trim();
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const safe = getSafeUser(req.userId!);
  if (!safe) return res.status(404).json({ error: 'User not found.' });
  res.json(safe);
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const { fullName, avatarUrl } = req.body || {};
  const cleanName = String(fullName || '').trim();
  if (cleanName.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });

  const safeAvatar =
    typeof avatarUrl === 'string' &&
    (avatarUrl === '' || avatarUrl.startsWith('/src/assets/') || /^https?:\/\//i.test(avatarUrl))
      ? avatarUrl
      : '';

  db.prepare('UPDATE users SET full_name = ?, avatar_url = ? WHERE id = ?').run(cleanName, safeAvatar, req.userId!);
  res.json(getSafeUser(req.userId!));
});

app.post('/api/auth/change-pin', requireAuth, rateLimit(10, 60_000), (req: AuthedRequest, res) => {
  const { currentPin, newPin } = req.body || {};
  const cleanCur = String(currentPin || '').replace(/\D/g, '');
  const cleanNew = String(newPin || '').replace(/\D/g, '');
  if (cleanNew.length !== 4 && cleanNew.length !== 6) {
    return res.status(400).json({ error: 'New PIN must be 4 or 6 digits.' });
  }
  const user = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(req.userId!) as { pin_hash: string };
  if (!verifySecret(cleanCur, user.pin_hash)) {
    return res.status(400).json({ error: 'Current payment PIN is incorrect.' });
  }
  db.prepare('UPDATE users SET pin_hash = ?, pin_length = ?, failed_pin_attempts = 0, pin_locked_until = NULL WHERE id = ?').run(
    hashSecret(cleanNew),
    cleanNew.length,
    req.userId!
  );
  notify(req.userId!, 'security_alert', 'Payment PIN Updated', 'Your wallet payment PIN was changed successfully.');
  writeAudit(req.userId!, 'PIN_CHANGE', 'User updated payment PIN');
  res.json({ ok: true, pinLength: cleanNew.length });
});

app.post('/api/auth/forgot-pin-demo', rateLimit(10, 60_000), (req, res) => {
  const { mobile, password, newPin } = req.body || {};
  const cleanMobile = String(mobile || '').replace(/\D/g, '');
  const cleanNewPin = String(newPin || '').replace(/\D/g, '');
  if (cleanMobile.length !== 10 || !password) {
    return res.status(400).json({ error: 'Mobile number and account password are required.' });
  }
  if (cleanNewPin.length !== 4 && cleanNewPin.length !== 6) {
    return res.status(400).json({ error: 'New PIN must be 4 or 6 digits.' });
  }
  const row = db
    .prepare('SELECT id, password_hash FROM users WHERE mobile = ?')
    .get(cleanMobile) as { id: string; password_hash: string } | undefined;
  if (!row || !verifySecret(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Account verification failed. Check your mobile and password.' });
  }
  db.prepare('UPDATE users SET pin_hash = ?, pin_length = ?, failed_pin_attempts = 0, pin_locked_until = NULL WHERE id = ?').run(
    hashSecret(cleanNewPin),
    cleanNewPin.length,
    row.id
  );
  notify(row.id, 'security_alert', 'Payment PIN Reset (Demo Flow)', 'Your payment PIN was reset after password verification.');
  res.json({ ok: true, message: 'Demo PIN reset successful. You can now use your new PIN.' });
});

// ---------- WALLET & CONTACTS ----------
app.get('/api/wallet', requireAuth, (req: AuthedRequest, res) => {
  const wallet = db
    .prepare('SELECT balance, currency, wallet_code, updated_at FROM wallets WHERE user_id = ?')
    .get(req.userId!);
  const pendingConfirmCount = db
    .prepare(
      `SELECT COUNT(*) as c FROM transactions WHERE receiver_id = ? AND status = 'sent_pending_confirm'`
    )
    .get(req.userId!) as { c: number };
  res.json({ wallet, pendingConfirmCount: pendingConfirmCount.c });
});

app.post('/api/wallet/add-money', requireAuth, rateLimit(15, 60_000), (req: AuthedRequest, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < 100 || amount > 50000) {
    return res.status(400).json({ error: 'Demo top-up amount must be between ₹100 and ₹50,000.' });
  }
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE wallets SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE user_id = ?').run(
      amount,
      now,
      req.userId!
    );
    notify(req.userId!, 'payment_received', 'Demo Money Added', `₹${amount.toLocaleString('en-IN')} added to your demo wallet balance.`);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const wallet = db.prepare('SELECT balance, currency, wallet_code, updated_at FROM wallets WHERE user_id = ?').get(req.userId!);
  writeAudit(req.userId!, 'WALLET_TOPUP', `Added demo ₹${amount}`);
  res.json({ wallet });
});

app.get('/api/users/search', requireAuth, (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim();
  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.mobile, u.avatar_url, w.wallet_code,
              (SELECT COUNT(*) FROM scam_reports sr WHERE sr.target_mobile = u.mobile AND sr.status != 'dismissed') as report_count,
              (SELECT ROUND(AVG(ur.rating), 1) FROM user_reviews ur WHERE ur.target_mobile = u.mobile) as avg_rating
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.id != ? AND (u.full_name LIKE ? OR u.mobile LIKE ?)
       ORDER BY u.full_name ASC
       LIMIT 20`
    )
    .all(req.userId!, like, like);
  res.json({ users: rows });
});

app.get('/api/users/by-mobile/:mobile', requireAuth, (req: AuthedRequest, res) => {
  const mobile = String(req.params.mobile || '').replace(/\D/g, '');
  if (mobile.length !== 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
  }
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.mobile, u.avatar_url, w.wallet_code,
              (SELECT COUNT(*) FROM scam_reports sr WHERE sr.target_mobile = u.mobile AND sr.status != 'dismissed') as report_count,
              (SELECT ROUND(AVG(ur.rating), 1) FROM user_reviews ur WHERE ur.target_mobile = u.mobile) as avg_rating
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.mobile = ?`
    )
    .get(mobile) as { id: string } | undefined;

  if (!row) {
    return res.status(404).json({ error: 'This mobile number is not registered on AccessiblePay AI.' });
  }
  if (row.id === req.userId!) {
    return res.status(400).json({ error: 'You cannot send money to your own wallet number.' });
  }
  res.json({ user: row });
});

// ---------- AI RISK ANALYSIS ----------
app.post('/api/payments/analyze', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const mobile = String(req.body?.recipientMobile || '').replace(/\D/g, '');
    const amount = Number(req.body?.amount);
    const language = String(req.body?.language || 'en');

    if (mobile.length !== 10) return res.status(400).json({ error: 'Valid 10-digit recipient mobile number is required.' });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Amount must be greater than ₹0.' });

    const receiver = db.prepare('SELECT id, full_name, mobile FROM users WHERE mobile = ?').get(mobile) as
      | { id: string; full_name: string; mobile: string }
      | undefined;
    if (!receiver) {
      return res.status(404).json({ error: 'Cannot analyze transfer: mobile number is not registered on AccessiblePay AI.' });
    }
    if (receiver.id === req.userId!) {
      return res.status(400).json({ error: 'Cannot transfer to your own mobile number.' });
    }

    const sender = db
      .prepare(
        `SELECT u.failed_pin_attempts, w.balance FROM users u JOIN wallets w ON w.user_id = u.id WHERE u.id = ?`
      )
      .get(req.userId!) as { failed_pin_attempts: number; balance: number };

    if (amount > sender.balance) {
      return res.status(400).json({
        error: `Insufficient demo wallet balance. Available balance is ₹${sender.balance.toLocaleString('en-IN')}.`,
      });
    }

    const result = evaluateTransactionRisk({
      senderId: req.userId!,
      receiverId: receiver.id,
      receiverMobile: receiver.mobile,
      receiverName: receiver.full_name,
      amount,
      senderBalance: sender.balance,
      failedPinAttempts: sender.failed_pin_attempts,
    });

    // Enrich with Gemini plain-language accessible explanation if configured
    const aiResp = await generateRiskExplanationWithAI(result, language, amount);
    if (aiResp.usedGemini) {
      result.engineType = 'hybrid_rule_plus_gemini';
      result.aiExplanation = aiResp.explanation;
    }

    const analysisId = generateId('ra');
    db.prepare(
      `INSERT INTO payment_risk_analysis
       (id, transaction_id, sender_id, receiver_mobile, amount, risk_score, risk_status, engine_type, summary, ai_explanation, features_json, alerts_json, blocked, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      analysisId,
      req.userId!,
      receiver.mobile,
      amount,
      result.riskScore,
      result.riskStatus,
      result.engineType,
      result.summary,
      result.aiExplanation,
      JSON.stringify(result.features),
      JSON.stringify(result.alerts),
      result.blocked ? 1 : 0,
      new Date().toISOString()
    );

    if (result.blocked) {
      notify(
        req.userId!,
        'security_alert',
        'High-Risk Transfer Blocked',
        `AI Risk Check blocked ₹${amount.toLocaleString('en-IN')} to ${receiver.full_name} (Score ${result.riskScore}/100).`
      );
    }

    res.json({ analysisId, ...result });
  } catch (err) {
    console.error('Risk analysis error:', err);
    res.status(500).json({ error: 'Unable to run AI risk analysis right now.' });
  }
});

// ---------- SEND MONEY (ATOMIC SQLITE TRANSACTION) ----------
app.post('/api/payments/send', requireAuth, rateLimit(20, 60_000), (req: AuthedRequest, res) => {
  const {
    recipientMobile,
    amount: rawAmount,
    pin,
    note = '',
    category = 'Transfer',
    mode = 'wallet',
    idempotencyKey,
    analysisId,
    warningAcknowledged = false,
  } = req.body || {};

  const mobile = String(recipientMobile || '').replace(/\D/g, '');
  const amount = Math.round(Number(rawAmount) * 100) / 100;
  const cleanPin = String(pin || '').replace(/\D/g, '');
  const cleanNote = String(note || '').trim().slice(0, 140);
  const cleanCategory = String(category || 'Transfer').trim().slice(0, 40);
  const cleanMode = mode === 'qr' || mode === 'voice' || mode === 'offline_sync' ? mode : 'wallet';
  const cleanIdemp = typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim().slice(0, 80) : generateId('idem');

  if (mobile.length !== 10) return res.status(400).json({ error: 'Valid 10-digit recipient mobile number is required.' });
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
  if (amount > 200000) return res.status(400).json({ error: 'Single demo wallet transfer limit is ₹2,00,000.' });

  // Duplicate idempotency check
  const existing = db.prepare('SELECT id, tx_code, status FROM transactions WHERE idempotency_key = ?').get(cleanIdemp) as
    | { id: string; tx_code: string; status: string }
    | undefined;
  if (existing) {
    return res.status(409).json({
      error: `Duplicate transaction prevented. This payment (${existing.tx_code}) was already processed.`,
      transactionId: existing.id,
    });
  }

  const receiver = db.prepare('SELECT id, full_name, mobile FROM users WHERE mobile = ?').get(mobile) as
    | { id: string; full_name: string; mobile: string }
    | undefined;
  if (!receiver) {
    return res.status(404).json({ error: 'Cannot send money: mobile number is not registered.' });
  }
  if (receiver.id === req.userId!) {
    return res.status(400).json({ error: 'Cannot send money to your own wallet.' });
  }

  const sender = db
    .prepare(
      `SELECT u.id, u.full_name, u.pin_hash, u.failed_pin_attempts, u.pin_locked_until, w.balance
       FROM users u JOIN wallets w ON w.user_id = u.id WHERE u.id = ?`
    )
    .get(req.userId!) as {
    id: string;
    full_name: string;
    pin_hash: string;
    failed_pin_attempts: number;
    pin_locked_until: number | null;
    balance: number;
  };

  if (sender.pin_locked_until && sender.pin_locked_until > Date.now()) {
    const mins = Math.ceil((sender.pin_locked_until - Date.now()) / 60000);
    return res.status(423).json({ error: `Payment PIN temporarily locked after repeated failures. Try again in ${mins} min.` });
  }

  // Re-run risk analysis server-side to prevent bypassing high-risk blocks
  const risk = evaluateTransactionRisk({
    senderId: req.userId!,
    receiverId: receiver.id,
    receiverMobile: receiver.mobile,
    receiverName: receiver.full_name,
    amount,
    senderBalance: sender.balance,
    failedPinAttempts: sender.failed_pin_attempts,
  });

  if (risk.blocked) {
    const txId = generateId('tx');
    const txCode = generateTransactionCode();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO transactions (id, tx_code, idempotency_key, sender_id, receiver_id, amount, currency, category, note, mode, status, risk_score, risk_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, 'blocked_high_risk', ?, ?, ?, ?)`
    ).run(txId, txCode, cleanIdemp, req.userId!, receiver.id, amount, cleanCategory, cleanNote, cleanMode, risk.riskScore, risk.riskStatus, now, now);
    return res.status(403).json({
      error: `Transfer blocked by AI Security Check (Risk Score ${risk.riskScore}/100). ${risk.summary}`,
      risk,
    });
  }

  if (risk.riskStatus === 'WARNING' && !warningAcknowledged) {
    return res.status(400).json({ error: 'Please acknowledge the risk warning before confirming this transfer.', risk });
  }

  if (!verifySecret(cleanPin, sender.pin_hash)) {
    const nextFails = sender.failed_pin_attempts + 1;
    const lockUntil = nextFails >= 5 ? Date.now() + 5 * 60 * 1000 : null;
    db.prepare('UPDATE users SET failed_pin_attempts = ?, pin_locked_until = ? WHERE id = ?').run(
      nextFails,
      lockUntil,
      req.userId!
    );
    notify(
      req.userId!,
      'security_alert',
      'Invalid Payment PIN Attempt',
      `Failed PIN attempt #${nextFails} on a transfer of ₹${amount.toLocaleString('en-IN')}.`
    );
    writeAudit(req.userId!, 'PIN_FAILED', `Failed PIN #${nextFails} for ₹${amount}`);
    return res.status(401).json({
      error: lockUntil
        ? 'Invalid PIN. Too many attempts — wallet PIN locked for 5 minutes.'
        : `Invalid payment PIN. (${5 - nextFails} attempts remaining before temporary lock.)`,
      failedAttempts: nextFails,
    });
  }

  if (amount > sender.balance) {
    return res.status(400).json({
      error: `Insufficient wallet balance. Available: ₹${sender.balance.toLocaleString('en-IN')}.`,
    });
  }

  const txId = generateId('tx');
  const txCode = generateTransactionCode();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    // Atomic conditional balance debit
    const debit = db
      .prepare('UPDATE wallets SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE user_id = ? AND balance >= ?')
      .run(amount, now, req.userId!, amount);
    if (debit.changes === 0) {
      throw new Error('INSUFFICIENT_FUNDS');
    }

    db.prepare('UPDATE wallets SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE user_id = ?').run(
      amount,
      now,
      receiver.id
    );

    db.prepare('UPDATE users SET failed_pin_attempts = 0, pin_locked_until = NULL WHERE id = ?').run(req.userId!);

    // Initial transfer status is BLUE TICK: sent_pending_confirm
    db.prepare(
      `INSERT INTO transactions (id, tx_code, idempotency_key, sender_id, receiver_id, amount, currency, category, note, mode, status, risk_score, risk_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, 'sent_pending_confirm', ?, ?, ?, ?)`
    ).run(txId, txCode, cleanIdemp, req.userId!, receiver.id, amount, cleanCategory, cleanNote, cleanMode, risk.riskScore, risk.riskStatus, now, now);

    if (analysisId && typeof analysisId === 'string') {
      db.prepare('UPDATE payment_risk_analysis SET transaction_id = ? WHERE id = ? AND sender_id = ?').run(
        txId,
        analysisId,
        req.userId!
      );
    }

    notify(
      req.userId!,
      'payment_sent',
      'Payment Sent (Blue Tick)',
      `₹${amount.toLocaleString('en-IN')} sent to ${receiver.full_name}. Waiting for receiver confirmation.`,
      txId
    );
    notify(
      receiver.id,
      'payment_received',
      'Incoming Payment — Confirm Receipt',
      `${sender.full_name} sent you ₹${amount.toLocaleString('en-IN')}. Tap Confirm Receipt to turn the Blue Tick into a Green Tick.`,
      txId
    );

    const updatedBal = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(req.userId!) as { balance: number };
    if (updatedBal.balance < 1000) {
      notify(
        req.userId!,
        'low_balance',
        'Low Demo Wallet Balance',
        `Your wallet balance is ₹${updatedBal.balance.toLocaleString('en-IN')}. Add demo funds to keep testing.`
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (err instanceof Error && err.message === 'INSUFFICIENT_FUNDS') {
      return res.status(400).json({ error: 'Insufficient wallet balance.' });
    }
    console.error('Transfer commit error:', err);
    return res.status(500).json({ error: 'Transfer failed safely. No balance was changed.' });
  }

  writeAudit(req.userId!, 'PAYMENT_SENT', `Sent ₹${amount} to ${receiver.mobile} (${txCode})`);
  const tx = db
    .prepare(
      `SELECT t.*, s.full_name as sender_name, s.mobile as sender_mobile, r.full_name as receiver_name, r.mobile as receiver_mobile
       FROM transactions t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       WHERE t.id = ?`
    )
    .get(txId);
  const wallet = db.prepare('SELECT balance, currency, wallet_code FROM wallets WHERE user_id = ?').get(req.userId!);

  res.status(201).json({ transaction: tx, wallet, risk });
});

// ---------- RECEIVER CONFIRMATION (BLUE TICK -> GREEN TICK) ----------
app.post('/api/payments/:id/confirm-receipt', requireAuth, (req: AuthedRequest, res) => {
  const txId = String(req.params.id);
  const note = String(req.body?.note || 'Receipt confirmed by recipient').trim().slice(0, 120);

  const tx = db
    .prepare(
      `SELECT t.*, s.full_name as sender_name, r.full_name as receiver_name
       FROM transactions t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       WHERE t.id = ?`
    )
    .get(txId) as { id: string; tx_code: string; sender_id: string; receiver_id: string; amount: number; status: string; sender_name: string; receiver_name: string } | undefined;

  if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
  if (tx.receiver_id !== req.userId!) {
    return res.status(403).json({ error: 'Only the recipient can confirm receipt of this payment.' });
  }
  if (tx.status === 'confirmed') {
    return res.json({ ok: true, status: 'confirmed', alreadyConfirmed: true });
  }
  if (tx.status !== 'sent_pending_confirm') {
    return res.status(400).json({ error: 'This transaction cannot be confirmed.' });
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE transactions SET status = 'confirmed', updated_at = ? WHERE id = ?`).run(now, txId);
    db.prepare(
      'INSERT OR IGNORE INTO transaction_confirmations (id, transaction_id, confirmed_by, confirmed_at, note) VALUES (?, ?, ?, ?, ?)'
    ).run(generateId('cf'), txId, req.userId!, now, note);
    notify(
      tx.sender_id,
      'payment_confirmed',
      'Receipt Confirmed (Green Tick)',
      `${tx.receiver_name} confirmed receiving ₹${tx.amount.toLocaleString('en-IN')} (${tx.tx_code}).`,
      txId
    );
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  writeAudit(req.userId!, 'RECEIPT_CONFIRMED', `Confirmed ${tx.tx_code}`);
  res.json({ ok: true, status: 'confirmed', confirmedAt: now });
});

// ---------- TRANSACTIONS ----------
app.get('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
  const search = String(req.query.search || '').trim();
  const filter = String(req.query.filter || 'all');
  const limit = Math.min(Number(req.query.limit) || 100, 200);

  let sql = `
    SELECT t.*,
           s.full_name as sender_name, s.mobile as sender_mobile, s.avatar_url as sender_avatar,
           r.full_name as receiver_name, r.mobile as receiver_mobile, r.avatar_url as receiver_avatar,
           c.confirmed_at
    FROM transactions t
    JOIN users s ON s.id = t.sender_id
    JOIN users r ON r.id = t.receiver_id
    LEFT JOIN transaction_confirmations c ON c.transaction_id = t.id
    WHERE (t.sender_id = ? OR t.receiver_id = ?)
  `;
  const params: Array<string | number> = [req.userId!, req.userId!];

  if (filter === 'sent') {
    sql += ' AND t.sender_id = ?';
    params.push(req.userId!);
  } else if (filter === 'received') {
    sql += ' AND t.receiver_id = ?';
    params.push(req.userId!);
  } else if (filter === 'pending') {
    sql += ` AND t.status = 'sent_pending_confirm'`;
  } else if (filter === 'confirmed') {
    sql += ` AND t.status = 'confirmed'`;
  } else if (filter === 'failed') {
    sql += ` AND t.status = 'failed'`;
  } else if (filter === 'blocked') {
    sql += ` AND t.status = 'blocked_high_risk'`;
  }

  if (search) {
    sql += ` AND (t.tx_code LIKE ? OR t.note LIKE ? OR t.category LIKE ? OR s.full_name LIKE ? OR r.full_name LIKE ? OR s.mobile LIKE ? OR r.mobile LIKE ?)`;
    const like = `%${search}%`;
    params.push(like, like, like, like, like, like, like);
  }

  sql += ' ORDER BY t.created_at DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params);
  res.json({ transactions: rows });
});

app.get('/api/transactions/:id', requireAuth, (req: AuthedRequest, res) => {
  const txId = String(req.params.id);
  const tx = db
    .prepare(
      `SELECT t.*,
              s.full_name as sender_name, s.mobile as sender_mobile, s.avatar_url as sender_avatar,
              r.full_name as receiver_name, r.mobile as receiver_mobile, r.avatar_url as receiver_avatar,
              c.confirmed_at, c.note as confirmation_note
       FROM transactions t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       LEFT JOIN transaction_confirmations c ON c.transaction_id = t.id
       WHERE t.id = ?`
    )
    .get(txId) as { sender_id: string; receiver_id: string } | undefined;

  if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
  if (tx.sender_id !== req.userId! && tx.receiver_id !== req.userId!) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const risk = db.prepare('SELECT * FROM payment_risk_analysis WHERE transaction_id = ? LIMIT 1').get(txId) as
    | { features_json: string; alerts_json: string }
    | undefined;

  res.json({
    transaction: tx,
    riskAnalysis: risk
      ? {
          ...risk,
          features: JSON.parse(risk.features_json || '[]'),
          alerts: JSON.parse(risk.alerts_json || '[]'),
        }
      : null,
  });
});

// ---------- ANALYTICS ----------
app.get('/api/analytics', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM transactions
       WHERE (sender_id = ? OR receiver_id = ?) AND status IN ('confirmed','sent_pending_confirm')
       ORDER BY created_at ASC`
    )
    .all(req.userId!, req.userId!) as Array<{
    sender_id: string;
    receiver_id: string;
    amount: number;
    category: string;
    status: string;
    created_at: string;
  }>;

  let totalSent = 0;
  let totalReceived = 0;
  let weeklyExpenses = 0;
  let monthlyExpenses = 0;
  const now = Date.now();
  const categories = new Map<string, number>();
  const dayBuckets = new Map<string, { day: string; sent: number; received: number }>();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
    dayBuckets.set(d.toISOString().slice(0, 10), { day: label, sent: 0, received: 0 });
  }

  const wallet = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(req.userId!) as { balance: number };
  let runningBalance = wallet.balance;

  for (const r of rows) {
    const ts = new Date(r.created_at).getTime();
    const ageDays = (now - ts) / 86400000;
    const key = r.created_at.slice(0, 10);

    if (r.sender_id === req.userId!) {
      totalSent += r.amount;
      if (ageDays <= 7) weeklyExpenses += r.amount;
      if (ageDays <= 30) monthlyExpenses += r.amount;
      categories.set(r.category, (categories.get(r.category) || 0) + r.amount);
      if (dayBuckets.has(key)) dayBuckets.get(key)!.sent += r.amount;
    } else {
      totalReceived += r.amount;
      if (dayBuckets.has(key)) dayBuckets.get(key)!.received += r.amount;
    }
  }

  // Construct approximate balance trajectory
  const balanceTrend = Array.from(dayBuckets.entries())
    .reverse()
    .map(([, val]) => {
      const point = { day: val.day, balance: Math.max(0, Math.round(runningBalance)) };
      runningBalance = runningBalance + val.sent - val.received;
      return point;
    })
    .reverse();

  res.json({
    totalSent: Math.round(totalSent * 100) / 100,
    totalReceived: Math.round(totalReceived * 100) / 100,
    weeklyExpenses: Math.round(weeklyExpenses * 100) / 100,
    monthlyExpenses: Math.round(monthlyExpenses * 100) / 100,
    transactionCount: rows.length,
    categories: Array.from(categories.entries()).map(([name, value]) => ({ name, value })),
    dailyTrend: Array.from(dayBuckets.values()),
    balanceTrend,
  });
});

// ---------- VOICE NLP ----------
app.post('/api/ai/voice-intent', requireAuth, rateLimit(30, 60_000), async (req: AuthedRequest, res) => {
  const transcript = String(req.body?.transcript || '').trim().slice(0, 300);
  const language = String(req.body?.language || 'en');
  if (!transcript) {
    return res.status(400).json({ error: 'Please speak or type a command first.' });
  }
  const contacts = db
    .prepare('SELECT full_name, mobile FROM users WHERE id != ? LIMIT 15')
    .all(req.userId!) as Array<{ full_name: string; mobile: string }>;

  const result = await parseVoiceCommandWithAI(transcript, language, contacts);
  res.json(result);
});

// ---------- DEMO CREDIT CARDS (MASKED ONLY — NO CVV!) ----------
app.get('/api/cards', requireAuth, (req: AuthedRequest, res) => {
  const cards = db
    .prepare('SELECT id, nickname, card_type, last4, expiry, credit_limit, available_credit, spend_alert_threshold, created_at FROM credit_cards WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.userId!);
  res.json({ cards });
});

app.post('/api/cards', requireAuth, (req: AuthedRequest, res) => {
  const { nickname, cardType, last4, expiry, creditLimit, spendAlertThreshold } = req.body || {};
  const cleanLast4 = String(last4 || '').replace(/\D/g, '').slice(-4);
  if (!nickname || cleanLast4.length !== 4) {
    return res.status(400).json({ error: 'Provide a card nickname and exactly 4 masked ending digits. Never enter real CVV or full card numbers.' });
  }
  const limitVal = Number(creditLimit);
  if (!Number.isFinite(limitVal) || limitVal < 1000) {
    return res.status(400).json({ error: 'Credit limit must be at least ₹1,000.' });
  }
  const id = generateId('card');
  db.prepare(
    `INSERT INTO credit_cards (id, user_id, nickname, card_type, last4, expiry, credit_limit, available_credit, spend_alert_threshold, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.userId!,
    String(nickname).trim().slice(0, 40),
    String(cardType || 'Visa').slice(0, 20),
    cleanLast4,
    String(expiry || '12/29').slice(0, 7),
    limitVal,
    limitVal,
    Number(spendAlertThreshold) || Math.round(limitVal * 0.2),
    new Date().toISOString()
  );
  res.status(201).json({ id });
});

app.delete('/api/cards/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM credit_cards WHERE id = ? AND user_id = ?').run(String(req.params.id), req.userId!);
  res.json({ ok: true });
});

// ---------- SCAM ALERTS & REVIEWS ----------
app.get('/api/scam-alerts', requireAuth, (req: AuthedRequest, res) => {
  const mobile = String(req.query.mobile || '').replace(/\D/g, '');
  const summary = db
    .prepare(
      `SELECT sr.target_mobile,
              COUNT(*) as report_count,
              MAX(sr.created_at) as last_reported_at,
              (SELECT u.full_name FROM users u WHERE u.mobile = sr.target_mobile LIMIT 1) as registered_name,
              (SELECT ROUND(AVG(ur.rating), 1) FROM user_reviews ur WHERE ur.target_mobile = sr.target_mobile) as avg_rating
       FROM scam_reports sr
       WHERE sr.status != 'dismissed' ${mobile ? 'AND sr.target_mobile LIKE ?' : ''}
       GROUP BY sr.target_mobile
       ORDER BY report_count DESC`
    )
    .all(...(mobile ? [`%${mobile}%`] : []));

  const reports = db
    .prepare(
      `SELECT sr.id, sr.target_mobile, sr.transaction_id, sr.reason, sr.description, sr.severity, sr.status, sr.created_at
       FROM scam_reports sr
       ${mobile ? 'WHERE sr.target_mobile LIKE ?' : ''}
       ORDER BY sr.created_at DESC
       LIMIT 50`
    )
    .all(...(mobile ? [`%${mobile}%`] : []));

  const reviews = db
    .prepare(
      `SELECT ur.id, ur.target_mobile, ur.rating, ur.comment, ur.created_at, u.full_name as reviewer_name
       FROM user_reviews ur
       JOIN users u ON u.id = ur.reviewer_id
       ${mobile ? 'WHERE ur.target_mobile LIKE ?' : ''}
       ORDER BY ur.created_at DESC
       LIMIT 30`
    )
    .all(...(mobile ? [`%${mobile}%`] : []));

  res.json({ summary, reports, reviews });
});

app.post('/api/scam-alerts', requireAuth, (req: AuthedRequest, res) => {
  const { targetMobile, transactionId, reason, description, severity = 'medium' } = req.body || {};
  const cleanMobile = String(targetMobile || '').replace(/\D/g, '');
  if (cleanMobile.length !== 10) return res.status(400).json({ error: 'Target mobile number must be 10 digits.' });
  if (!reason || !description) return res.status(400).json({ error: 'Please include a reason and brief description.' });

  const id = generateId('sr');
  const safeSeverity = ['low', 'medium', 'high'].includes(severity) ? severity : 'medium';
  db.prepare(
    `INSERT INTO scam_reports (id, reporter_id, target_mobile, transaction_id, reason, description, severity, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'unverified', ?)`
  ).run(
    id,
    req.userId!,
    cleanMobile,
    transactionId ? String(transactionId) : null,
    String(reason).trim().slice(0, 60),
    String(description).trim().slice(0, 400),
    safeSeverity,
    new Date().toISOString()
  );
  writeAudit(req.userId!, 'SCAM_REPORTED', `Filed unverified report for ${cleanMobile}`);
  res.status(201).json({ id, status: 'unverified' });
});

app.post('/api/reviews', requireAuth, (req: AuthedRequest, res) => {
  const { targetMobile, rating, comment = '' } = req.body || {};
  const cleanMobile = String(targetMobile || '').replace(/\D/g, '');
  const score = Number(rating);
  if (cleanMobile.length !== 10) return res.status(400).json({ error: 'Mobile number must be 10 digits.' });
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
  }
  const id = generateId('rev');
  db.prepare(
    'INSERT INTO user_reviews (id, reviewer_id, target_mobile, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, req.userId!, cleanMobile, score, String(comment).trim().slice(0, 240), new Date().toISOString());
  res.status(201).json({ id });
});

// ---------- OFFLINE WALLET SIMULATION QUEUE ----------
app.get('/api/offline', requireAuth, (req: AuthedRequest, res) => {
  const items = db
    .prepare('SELECT * FROM offline_transactions WHERE sender_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(req.userId!);
  res.json({ items });
});

app.post('/api/offline/queue', requireAuth, (req: AuthedRequest, res) => {
  const { clientQueueId, recipientMobile, amount, note = '' } = req.body || {};
  const cleanMobile = String(recipientMobile || '').replace(/\D/g, '');
  const amt = Number(amount);
  const queueId = typeof clientQueueId === 'string' && clientQueueId.trim() ? clientQueueId.trim() : generateId('offq');

  if (cleanMobile.length !== 10) return res.status(400).json({ error: 'Recipient mobile must be 10 digits.' });
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Amount must be greater than zero.' });

  const dup = db.prepare('SELECT id FROM offline_transactions WHERE client_queue_id = ?').get(queueId);
  if (dup) return res.status(409).json({ error: 'Duplicate offline queue request ignored.' });

  const id = generateId('off');
  db.prepare(
    `INSERT INTO offline_transactions (id, client_queue_id, sender_id, receiver_mobile, amount, note, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)`
  ).run(id, queueId, req.userId!, cleanMobile, amt, String(note).trim().slice(0, 120), new Date().toISOString());

  res.status(201).json({ id, clientQueueId: queueId, status: 'queued' });
});

app.post('/api/offline/sync', requireAuth, (req: AuthedRequest, res) => {
  const pin = String(req.body?.pin || '').replace(/\D/g, '');
  const sender = db
    .prepare('SELECT u.full_name, u.pin_hash, u.failed_pin_attempts, w.balance FROM users u JOIN wallets w ON w.user_id = u.id WHERE u.id = ?')
    .get(req.userId!) as { full_name: string; pin_hash: string; failed_pin_attempts: number; balance: number };

  if (!verifySecret(pin, sender.pin_hash)) {
    return res.status(401).json({ error: 'Invalid payment PIN. Enter your valid PIN to reconcile queued offline payments.' });
  }

  const queued = db
    .prepare(`SELECT * FROM offline_transactions WHERE sender_id = ? AND status = 'queued' ORDER BY created_at ASC`)
    .all(req.userId!) as Array<{ id: string; client_queue_id: string; receiver_mobile: string; amount: number; note: string }>;

  const results: Array<{ id: string; status: string; message: string }> = [];
  const now = new Date().toISOString();

  for (const item of queued) {
    const receiver = db.prepare('SELECT id, full_name, mobile FROM users WHERE mobile = ?').get(item.receiver_mobile) as
      | { id: string; full_name: string; mobile: string }
      | undefined;

    if (!receiver || receiver.id === req.userId!) {
      db.prepare(`UPDATE offline_transactions SET status = 'conflict', conflict_reason = ?, synced_at = ? WHERE id = ?`).run(
        'Recipient not registered or self-transfer.',
        now,
        item.id
      );
      results.push({ id: item.id, status: 'conflict', message: 'Recipient unavailable' });
      continue;
    }

    const curBal = (db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(req.userId!) as { balance: number }).balance;
    if (item.amount > curBal) {
      db.prepare(`UPDATE offline_transactions SET status = 'conflict', conflict_reason = ?, synced_at = ? WHERE id = ?`).run(
        'Insufficient wallet balance at reconciliation time.',
        now,
        item.id
      );
      results.push({ id: item.id, status: 'conflict', message: 'Insufficient balance' });
      continue;
    }

    const risk = evaluateTransactionRisk({
      senderId: req.userId!,
      receiverId: receiver.id,
      receiverMobile: receiver.mobile,
      receiverName: receiver.full_name,
      amount: item.amount,
      senderBalance: curBal,
      failedPinAttempts: sender.failed_pin_attempts,
    });
    if (risk.blocked) {
      db.prepare(`UPDATE offline_transactions SET status = 'conflict', conflict_reason = ?, synced_at = ? WHERE id = ?`).run(
        `Blocked by AI risk check (${risk.riskScore}/100).`,
        now,
        item.id
      );
      results.push({ id: item.id, status: 'conflict', message: 'High-risk blocked' });
      continue;
    }

    const txId = generateId('tx');
    const txCode = generateTransactionCode();
    db.exec('BEGIN IMMEDIATE');
    try {
      const debit = db.prepare('UPDATE wallets SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE user_id = ? AND balance >= ?').run(
        item.amount,
        now,
        req.userId!,
        item.amount
      );
      if (debit.changes === 0) throw new Error('Insufficient funds');
      db.prepare('UPDATE wallets SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE user_id = ?').run(item.amount, now, receiver.id);
      db.prepare(
        `INSERT INTO transactions (id, tx_code, idempotency_key, sender_id, receiver_id, amount, currency, category, note, mode, status, risk_score, risk_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'INR', 'Offline Sync', ?, 'offline_sync', 'sent_pending_confirm', ?, ?, ?, ?)`
      ).run(txId, txCode, `offsync_${item.client_queue_id}`, req.userId!, receiver.id, item.amount, item.note, risk.riskScore, risk.riskStatus, now, now);
      db.prepare(`UPDATE offline_transactions SET status = 'synced', synced_tx_id = ?, synced_at = ? WHERE id = ?`).run(txId, now, item.id);
      notify(receiver.id, 'payment_received', 'Offline Queue Synced', `${sender.full_name}'s queued payment of ₹${item.amount} has reconciled. Please confirm receipt.`, txId);
      db.exec('COMMIT');
      results.push({ id: item.id, status: 'synced', message: `Reconciled as ${txCode}` });
    } catch {
      db.exec('ROLLBACK');
      db.prepare(`UPDATE offline_transactions SET status = 'conflict', conflict_reason = 'Reconciliation failed', synced_at = ? WHERE id = ?`).run(now, item.id);
      results.push({ id: item.id, status: 'conflict', message: 'Sync error' });
    }
  }

  res.json({ syncedCount: results.filter((r) => r.status === 'synced').length, results });
});

// ---------- NOTIFICATIONS & SETTINGS ----------
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.userId!);
  res.json({ notifications: rows });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.userId!);
  res.json({ ok: true });
});

app.put('/api/settings', requireAuth, (req: AuthedRequest, res) => {
  const s = req.body || {};
  db.prepare(
    `UPDATE user_settings
     SET language = COALESCE(?, language),
         theme = COALESCE(?, theme),
         high_contrast = COALESCE(?, high_contrast),
         font_scale = COALESCE(?, font_scale),
         voice_auto_read = COALESCE(?, voice_auto_read),
         voice_captions = COALESCE(?, voice_captions),
         large_targets = COALESCE(?, large_targets),
         simple_mode = COALESCE(?, simple_mode),
         notify_payments = COALESCE(?, notify_payments),
         notify_security = COALESCE(?, notify_security),
         updated_at = ?
     WHERE user_id = ?`
  ).run(
    s.language ?? null,
    s.theme ?? null,
    typeof s.high_contrast === 'boolean' ? (s.high_contrast ? 1 : 0) : null,
    s.font_scale ?? null,
    typeof s.voice_auto_read === 'boolean' ? (s.voice_auto_read ? 1 : 0) : null,
    typeof s.voice_captions === 'boolean' ? (s.voice_captions ? 1 : 0) : null,
    typeof s.large_targets === 'boolean' ? (s.large_targets ? 1 : 0) : null,
    typeof s.simple_mode === 'boolean' ? (s.simple_mode ? 1 : 0) : null,
    typeof s.notify_payments === 'boolean' ? (s.notify_payments ? 1 : 0) : null,
    typeof s.notify_security === 'boolean' ? (s.notify_security ? 1 : 0) : null,
    new Date().toISOString(),
    req.userId!
  );
  const updated = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.userId!);
  res.json({ settings: updated });
});

// ---------- ADMIN CONSOLE (SEPARATE ROLE-GATED AUTH) ----------
function getAdminConfigRow() {
  return db.prepare(`SELECT value FROM admin_config WHERE key = 'admin_passcode_hash'`).get() as { value: string } | undefined;
}

app.get('/api/admin/status', (_req, res) => {
  const envPass = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const dbPass = Boolean(getAdminConfigRow());
  res.json({ configured: envPass || dbPass, source: envPass ? 'env' : dbPass ? 'claimed' : 'none' });
});

app.post('/api/admin/setup', rateLimit(10, 60_000), (req, res) => {
  const envPass = process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0;
  if (envPass || getAdminConfigRow()) {
    return res.status(409).json({ error: 'Admin passcode is already configured.' });
  }
  const password = String(req.body?.password || '');
  if (password.length < 8) {
    return res.status(400).json({ error: 'Choose an admin password with at least 8 characters.' });
  }
  const now = new Date().toISOString();
  // Create/ensure system admin owner record for session FK
  let adminUser = db.prepare(`SELECT id FROM users WHERE id = 'usr_admin_console'`).get() as { id: string } | undefined;
  if (!adminUser) {
    db.prepare(
      `INSERT INTO users (id, full_name, mobile, email, password_hash, pin_hash, pin_length, role, created_at)
       VALUES ('usr_admin_console', 'System Administrator', '0000000000', 'admin@accessiblepay.local', ?, ?, 6, 'admin', ?)`
    ).run(hashSecret(password), hashSecret('000000'), now);
    adminUser = { id: 'usr_admin_console' };
  }
  db.prepare(`INSERT INTO admin_config (key, value, updated_at) VALUES ('admin_passcode_hash', ?, ?)`).run(
    hashSecret(password),
    now
  );
  const token = createSession('usr_admin_console', 'admin');
  writeAudit('usr_admin_console', 'ADMIN_CLAIMED', 'First-run admin password configured.');
  res.status(201).json({ adminToken: token });
});

app.post('/api/admin/login', rateLimit(10, 60_000), (req, res) => {
  const password = String(req.body?.password || '');
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  let ok = false;

  if (envPass) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPass);
    ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  } else {
    const stored = getAdminConfigRow();
    if (!stored) {
      return res.status(400).json({ error: 'Admin password has not been claimed yet.' });
    }
    ok = verifySecret(password, stored.value);
  }

  if (!ok) {
    return res.status(401).json({ error: 'Invalid admin password.' });
  }

  const now = new Date().toISOString();
  const adminUser = db.prepare(`SELECT id FROM users WHERE id = 'usr_admin_console'`).get();
  if (!adminUser) {
    db.prepare(
      `INSERT INTO users (id, full_name, mobile, email, password_hash, pin_hash, pin_length, role, created_at)
       VALUES ('usr_admin_console', 'System Administrator', '0000000000', 'admin@accessiblepay.local', ?, ?, 6, 'admin', ?)`
    ).run(hashSecret(crypto.randomBytes(16).toString('hex')), hashSecret('000000'), now);
  }

  const token = createSession('usr_admin_console', 'admin');
  writeAudit('usr_admin_console', 'ADMIN_LOGIN', 'Admin signed into monitoring console.');
  res.json({ adminToken: token });
});

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.mobile, u.email, u.role, u.failed_pin_attempts, u.created_at, COALESCE(w.balance, 0) as balance
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.id != 'usr_admin_console'
       ORDER BY u.created_at DESC`
    )
    .all();

  const transactions = db
    .prepare(
      `SELECT t.id, t.tx_code, t.amount, t.category, t.mode, t.status, t.risk_score, t.risk_status, t.created_at,
              s.full_name as sender_name, s.mobile as sender_mobile, r.full_name as receiver_name, r.mobile as receiver_mobile
       FROM transactions t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       ORDER BY t.created_at DESC LIMIT 80`
    )
    .all();

  const scamReports = db
    .prepare(
      `SELECT sr.*, u.full_name as reporter_name
       FROM scam_reports sr
       JOIN users u ON u.id = sr.reporter_id
       ORDER BY sr.created_at DESC LIMIT 60`
    )
    .all();

  const fraudAlerts = db
    .prepare(
      `SELECT id, receiver_mobile, amount, risk_score, risk_status, summary, blocked, created_at
       FROM payment_risk_analysis
       WHERE risk_status IN ('WARNING','HIGH_RISK')
       ORDER BY created_at DESC LIMIT 30`
    )
    .all();

  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40').all();

  const totals = db
    .prepare(
      `SELECT COUNT(*) as tx_count,
              COALESCE(SUM(CASE WHEN status IN ('confirmed','sent_pending_confirm') THEN amount ELSE 0 END), 0) as volume,
              SUM(CASE WHEN status = 'blocked_high_risk' THEN 1 ELSE 0 END) as blocked_count
       FROM transactions`
    )
    .get();

  res.json({ users, transactions, scamReports, fraudAlerts, auditLogs, totals });
});

app.patch('/api/admin/scam-reports/:id', requireAdmin, (req, res) => {
  const status = String(req.body?.status || '');
  if (!['unverified', 'under_review', 'dismissed', 'escalated'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  db.prepare('UPDATE scam_reports SET status = ? WHERE id = ?').run(status, String(req.params.id));
  writeAudit('usr_admin_console', 'SCAM_REPORT_STATUS', `Set report ${req.params.id} to ${status}`);
  res.json({ ok: true });
});

// ---------- STATIC / VITE SETUP ----------
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AccessiblePay AI server running on http://localhost:${port}`);
  });
}

startServer();
