import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';

const DB_PATH = path.resolve(process.cwd(), 'accessiblepay.sqlite');

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derivedBuf = crypto.scryptSync(secret, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateTransactionCode(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `APAY-${stamp}-${rand}`;
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      mobile TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      pin_length INTEGER NOT NULL DEFAULT 4,
      avatar_url TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      failed_pin_attempts INTEGER NOT NULL DEFAULT 0,
      pin_locked_until INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_mobile ON users(mobile);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wallets (
      user_id TEXT PRIMARY KEY,
      balance REAL NOT NULL DEFAULT 0 CHECK (balance >= 0),
      currency TEXT NOT NULL DEFAULT 'INR',
      wallet_code TEXT UNIQUE NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      tx_code TEXT UNIQUE NOT NULL,
      idempotency_key TEXT UNIQUE,
      sender_id TEXT NOT NULL,
      receiver_id TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'INR',
      category TEXT NOT NULL DEFAULT 'Transfer',
      note TEXT DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'wallet',
      status TEXT NOT NULL,
      risk_score INTEGER DEFAULT 0,
      risk_status TEXT DEFAULT 'SAFE',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id),
      FOREIGN KEY (receiver_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_tx_sender ON transactions(sender_id);
    CREATE INDEX IF NOT EXISTS idx_tx_receiver ON transactions(receiver_id);
    CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);

    CREATE TABLE IF NOT EXISTS transaction_confirmations (
      id TEXT PRIMARY KEY,
      transaction_id TEXT UNIQUE NOT NULL,
      confirmed_by TEXT NOT NULL,
      confirmed_at TEXT NOT NULL,
      note TEXT DEFAULT '',
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
      FOREIGN KEY (confirmed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS payment_risk_analysis (
      id TEXT PRIMARY KEY,
      transaction_id TEXT,
      sender_id TEXT NOT NULL,
      receiver_mobile TEXT NOT NULL,
      amount REAL NOT NULL,
      risk_score INTEGER NOT NULL,
      risk_status TEXT NOT NULL,
      engine_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      ai_explanation TEXT DEFAULT '',
      features_json TEXT NOT NULL,
      alerts_json TEXT NOT NULL,
      blocked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS credit_cards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      nickname TEXT NOT NULL,
      card_type TEXT NOT NULL,
      last4 TEXT NOT NULL,
      expiry TEXT NOT NULL,
      credit_limit REAL NOT NULL,
      available_credit REAL NOT NULL,
      spend_alert_threshold REAL NOT NULL DEFAULT 10000,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scam_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL,
      target_mobile TEXT NOT NULL,
      transaction_id TEXT,
      reason TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'unverified',
      created_at TEXT NOT NULL,
      FOREIGN KEY (reporter_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_scam_mobile ON scam_reports(target_mobile);

    CREATE TABLE IF NOT EXISTS user_reviews (
      id TEXT PRIMARY KEY,
      reviewer_id TEXT NOT NULL,
      target_mobile TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (reviewer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      related_tx_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY,
      language TEXT NOT NULL DEFAULT 'en',
      theme TEXT NOT NULL DEFAULT 'light',
      high_contrast INTEGER NOT NULL DEFAULT 0,
      font_scale TEXT NOT NULL DEFAULT 'normal',
      voice_auto_read INTEGER NOT NULL DEFAULT 1,
      voice_captions INTEGER NOT NULL DEFAULT 1,
      large_targets INTEGER NOT NULL DEFAULT 0,
      simple_mode INTEGER NOT NULL DEFAULT 0,
      notify_payments INTEGER NOT NULL DEFAULT 1,
      notify_security INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offline_transactions (
      id TEXT PRIMARY KEY,
      client_queue_id TEXT UNIQUE NOT NULL,
      sender_id TEXT NOT NULL,
      receiver_mobile TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      note TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'queued',
      conflict_reason TEXT DEFAULT '',
      synced_tx_id TEXT,
      created_at TEXT NOT NULL,
      synced_at TEXT,
      FOREIGN KEY (sender_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  seedInitialDataIfEmpty();
}

function seedInitialDataIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (countRow.c > 0) return;

  const now = new Date();
  const isoAgo = (days: number, hours = 0) =>
    new Date(now.getTime() - days * 86400000 - hours * 3600000).toISOString();

  // Seed demo wallet sandbox accounts. Plaintext demo password/PIN are documented on the Login page for academic testing.
  const demoPass = 'Demo@2026';
  const demoPin = '1234';

  const arjunId = 'usr_arjun';
  const priyaId = 'usr_priya';
  const rameshId = 'usr_ramesh';
  const flaggedId = 'usr_flagged_sandbox';

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, mobile, email, password_hash, pin_hash, pin_length, avatar_url, role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run(
    arjunId,
    'Arjun Kumar',
    '9876543210',
    'arjun@accessiblepay.demo',
    hashSecret(demoPass),
    hashSecret(demoPin),
    4,
    '/src/assets/images/avatar_arjun_1797782814423.jpg',
    'user',
    isoAgo(60)
  );
  insertUser.run(
    priyaId,
    'Priya Sharma',
    '9123456780',
    'priya@accessiblepay.demo',
    hashSecret(demoPass),
    hashSecret(demoPin),
    4,
    '/src/assets/images/avatar_priya_1797782815174.jpg',
    'user',
    isoAgo(55)
  );
  insertUser.run(
    rameshId,
    'Ramesh Nair',
    '9988776655',
    'ramesh@accessiblepay.demo',
    hashSecret(demoPass),
    hashSecret(demoPin),
    4,
    '/src/assets/images/avatar_ramesh_1797782814247.jpg',
    'user',
    isoAgo(50)
  );
  // Sandbox account with multiple unverified community reports to demonstrate AI high-risk blocking
  insertUser.run(
    flaggedId,
    'Unverified Merchant Sandbox',
    '9000011111',
    'sandbox.flagged@accessiblepay.demo',
    hashSecret(crypto.randomBytes(16).toString('hex')),
    hashSecret('9999'),
    4,
    '',
    'user',
    isoAgo(20)
  );

  const insertWallet = db.prepare(`
    INSERT INTO wallets (user_id, balance, currency, wallet_code, updated_at)
    VALUES (?, ?, 'INR', ?, ?)
  `);
  insertWallet.run(arjunId, 25000, 'APAY-ARJUN-01', isoAgo(1));
  insertWallet.run(priyaId, 18500, 'APAY-PRIYA-02', isoAgo(1));
  insertWallet.run(rameshId, 42000, 'APAY-RAMESH-03', isoAgo(1));
  insertWallet.run(flaggedId, 500, 'APAY-TEST-99', isoAgo(1));

  const insertSettings = db.prepare(`
    INSERT INTO user_settings (user_id, language, theme, updated_at)
    VALUES (?, 'en', 'light', ?)
  `);
  insertSettings.run(arjunId, isoAgo(60));
  insertSettings.run(priyaId, isoAgo(55));
  insertSettings.run(rameshId, isoAgo(50));
  insertSettings.run(flaggedId, isoAgo(20));

  const insertTx = db.prepare(`
    INSERT INTO transactions (id, tx_code, idempotency_key, sender_id, receiver_id, amount, currency, category, note, mode, status, risk_score, risk_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertConfirm = db.prepare(`
    INSERT INTO transaction_confirmations (id, transaction_id, confirmed_by, confirmed_at, note)
    VALUES (?, ?, ?, ?, ?)
  `);

  const seededTxs = [
    {
      id: 'tx_seed_1',
      code: 'APAY-DEMO-1001',
      sender: arjunId,
      receiver: priyaId,
      amount: 1200,
      category: 'Food & Dining',
      note: 'Lunch split at canteen',
      status: 'confirmed',
      score: 12,
      rStatus: 'SAFE',
      days: 12,
    },
    {
      id: 'tx_seed_2',
      code: 'APAY-DEMO-1002',
      sender: priyaId,
      receiver: arjunId,
      amount: 850,
      category: 'Utilities',
      note: 'Wi-Fi bill share',
      status: 'confirmed',
      score: 9,
      rStatus: 'SAFE',
      days: 9,
    },
    {
      id: 'tx_seed_3',
      code: 'APAY-DEMO-1003',
      sender: arjunId,
      receiver: rameshId,
      amount: 2400,
      category: 'Healthcare',
      note: 'Pharmacy medicines',
      status: 'confirmed',
      score: 15,
      rStatus: 'SAFE',
      days: 6,
    },
    {
      id: 'tx_seed_4',
      code: 'APAY-DEMO-1004',
      sender: rameshId,
      receiver: arjunId,
      amount: 5000,
      category: 'Education',
      note: 'Project hardware components',
      status: 'sent_pending_confirm', // BLUE TICK waiting for Arjun to confirm -> GREEN TICK
      score: 14,
      rStatus: 'SAFE',
      days: 2,
    },
    {
      id: 'tx_seed_5',
      code: 'APAY-DEMO-1005',
      sender: arjunId,
      receiver: priyaId,
      amount: 650,
      category: 'Transport',
      note: 'Metro card recharge',
      status: 'sent_pending_confirm', // BLUE TICK waiting for Priya
      score: 11,
      rStatus: 'SAFE',
      days: 1,
    },
  ];

  for (const t of seededTxs) {
    const ts = isoAgo(t.days, 2);
    insertTx.run(
      t.id,
      t.code,
      `seed_${t.id}`,
      t.sender,
      t.receiver,
      t.amount,
      t.category,
      t.note,
      'wallet',
      t.status,
      t.score,
      t.rStatus,
      ts,
      ts
    );
    if (t.status === 'confirmed') {
      insertConfirm.run(`cf_${t.id}`, t.id, t.receiver, isoAgo(t.days, 1), 'Received safely');
    }
  }

  // Demo Risk Analysis record
  db.prepare(`
    INSERT INTO payment_risk_analysis (id, transaction_id, sender_id, receiver_mobile, amount, risk_score, risk_status, engine_type, summary, ai_explanation, features_json, alerts_json, blocked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    'ra_seed_1',
    'tx_seed_1',
    arjunId,
    '9123456780',
    1200,
    12,
    'SAFE',
    'rule_based_explainable',
    'Normal transaction amount to a known contact.',
    'This transfer is well within your typical spending range and goes to Priya Sharma, a previously confirmed contact.',
    JSON.stringify([
      { name: 'Base Baseline', impact: 6, value: 'Standard transfer' },
      { name: 'Amount vs Average', impact: 4, value: '₹1,200 vs ₹1,416 avg' },
      { name: 'Known Contact', impact: -4, value: 'Confirmed history' },
      { name: 'Community Safety', impact: 0, value: '0 reports' },
      { name: 'Velocity Check', impact: 6, value: 'Normal frequency' },
    ]),
    JSON.stringify([]),
    isoAgo(12, 2)
  );

  // Demo Masked Credit Cards (NO CVV, NO full card numbers)
  db.prepare(`
    INSERT INTO credit_cards (id, user_id, nickname, card_type, last4, expiry, credit_limit, available_credit, spend_alert_threshold, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('card_seed_1', arjunId, 'College Everyday Card', 'Visa', '4821', '09/28', 50000, 38400, 8000, isoAgo(40));
  db.prepare(`
    INSERT INTO credit_cards (id, user_id, nickname, card_type, last4, expiry, credit_limit, available_credit, spend_alert_threshold, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('card_seed_2', arjunId, 'Family Backup RuPay', 'RuPay', '9104', '04/29', 75000, 71200, 15000, isoAgo(30));

  // Unverified community scam reports targeting sandbox number 9000011111
  const insertScam = db.prepare(`
    INSERT INTO scam_reports (id, reporter_id, target_mobile, reason, description, severity, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertScam.run(
    'sr_seed_1',
    priyaId,
    '9000011111',
    'Lottery / Prize Claim',
    'Received an unexpected message asking to send a processing fee via wallet transfer. (Unverified community report)',
    'high',
    'under_review',
    isoAgo(7)
  );
  insertScam.run(
    'sr_seed_2',
    rameshId,
    '9000011111',
    'Impersonation Call',
    'Caller claimed to be bank support requesting urgent transfer. (Unverified community report)',
    'high',
    'unverified',
    isoAgo(3)
  );
  insertScam.run(
    'sr_seed_3',
    arjunId,
    '9000011111',
    'Fake Refund Link',
    'Suspicious refund request received during demo test. (Unverified community report)',
    'medium',
    'unverified',
    isoAgo(1)
  );

  // Reviews
  const insertReview = db.prepare(`
    INSERT INTO user_reviews (id, reviewer_id, target_mobile, rating, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertReview.run('rev_1', arjunId, '9123456780', 5, 'Fast receipt confirmation every time.', isoAgo(10));
  insertReview.run('rev_2', priyaId, '9988776655', 5, 'Reliable family transfer contact.', isoAgo(8));
  insertReview.run('rev_3', priyaId, '9000011111', 1, 'Multiple suspicious payment requests reported.', isoAgo(3));

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, message, is_read, related_tx_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    'ntf_1',
    arjunId,
    'payment_received',
    'Pending Receipt Confirmation',
    'Ramesh Nair sent ₹5,000.00 (Blue Tick). Tap Confirm Receipt to turn it into a Green Tick.',
    0,
    'tx_seed_4',
    isoAgo(2, 2)
  );
  insertNotif.run(
    'ntf_2',
    arjunId,
    'security_alert',
    'Community Safety Notice',
    '3 unverified community reports exist for sandbox number 9000011111. High-risk guardrails are active.',
    0,
    null,
    isoAgo(1, 5)
  );
  insertNotif.run(
    'ntf_3',
    priyaId,
    'payment_received',
    'Incoming Demo Transfer',
    'Arjun Kumar sent ₹650.00 for Metro card recharge. Please confirm receipt.',
    0,
    'tx_seed_5',
    isoAgo(1, 2)
  );

  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, details, created_at)
    VALUES (?, 'system', 'DATABASE_SEED', 'Initialized AccessiblePay AI demo SQLite schema and sandbox accounts.', ?)
  `).run(generateId('aud'), isoAgo(1));
}
