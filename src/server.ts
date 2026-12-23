import 'dotenv/config';
import { createServer } from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { WebSocketServer, WebSocket } from 'ws';

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT ?? 3100);
const jwtSecret = process.env.JWT_SECRET ?? '';
if (jwtSecret.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
const dbPath = path.resolve(process.env.DATABASE_PATH ?? './data/payments.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS admins (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, api_key_hash TEXT UNIQUE NOT NULL, api_key_last4 TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', warning_message TEXT NOT NULL DEFAULT 'Te avisamos que tu pago está próximo a vencer.', warning_at TEXT, warning_notified_at TEXT, block_message TEXT NOT NULL DEFAULT 'La cuenta está temporalmente bloqueada por falta de pago.', block_at TEXT, unblock_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`);
for (const column of ['warning_message TEXT NOT NULL DEFAULT \'Te avisamos que tu pago está próximo a vencer.\'', 'warning_at TEXT', 'warning_notified_at TEXT', 'block_message TEXT NOT NULL DEFAULT \'La cuenta está temporalmente bloqueada por falta de pago.\'', 'block_at TEXT', 'unblock_at TEXT']) {
  try { db.exec(`ALTER TABLE companies ADD COLUMN ${column}`); } catch { /* la columna ya existe */ }
}
const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD ?? '';
if (adminEmail && adminPassword) {
  // Las credenciales de despliegue son la fuente de verdad para el administrador inicial.
  // Esto también corrige el caso en que el volumen SQLite ya existía con credenciales anteriores.
  const existing = db.prepare('SELECT id FROM admins ORDER BY rowid LIMIT 1').get() as { id: string } | undefined;
  const passwordHash = bcrypt.hashSync(adminPassword, 12);
  if (existing) db.prepare('UPDATE admins SET email=?, password_hash=? WHERE id=?').run(adminEmail, passwordHash, existing.id);
  else db.prepare('INSERT INTO admins (id,email,password_hash) VALUES (?,?,?)').run(crypto.randomUUID(), adminEmail, passwordHash);
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',').map((x) => x.trim()) ?? false }));
app.use(express.json({ limit: '20kb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7' }));
app.use(express.static(path.resolve('public')));

type AuthRequest = Request & { admin?: { id: string; email: string } };
function auth(req: AuthRequest, res: Response, next: NextFunction) {
  const raw = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!raw) return res.status(401).json({ error: 'Autenticación requerida' });
  try { req.admin = jwt.verify(raw, jwtSecret) as { id: string; email: string }; next(); } catch { return res.status(401).json({ error: 'Token inválido o expirado' }); }
}
const hashKey = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const companyById = (id: string) => db.prepare('SELECT id,name,slug,api_key_last4,status,warning_message,warning_at,warning_notified_at,block_message,block_at,unblock_at,created_at,updated_at FROM companies WHERE id=?').get(id);
const sockets = new Map<string, Set<WebSocket>>();
function broadcast(companyId: string, event: string) {
  const company = companyById(companyId) as any;
  const clients = sockets.get(companyId); if (!company || !clients) return;
  const message = JSON.stringify({ event, timestamp: new Date().toISOString(), allowed: company.status === 'active', message: event === 'company.warning' ? company.warning_message : company.block_message, modal: { type: event === 'company.warning' ? 'warning' : 'blocked', title: event === 'company.warning' ? 'Aviso de pago' : 'Acceso bloqueado', message: event === 'company.warning' ? company.warning_message : company.block_message, canContinue: event === 'company.warning' }, company: { id: company.id, name: company.name, slug: company.slug } });
  for (const client of clients) if (client.readyState === WebSocket.OPEN) client.send(message);
}
function applySchedules() {
  const now = new Date().toISOString();
  const blocked = db.prepare(`SELECT id FROM companies WHERE status != 'blocked' AND block_at IS NOT NULL AND block_at <= ? AND (unblock_at IS NULL OR unblock_at > ?)`).all(now, now) as { id: string }[];
  db.prepare(`UPDATE companies SET status='blocked', updated_at=? WHERE status != 'blocked' AND block_at IS NOT NULL AND block_at <= ? AND (unblock_at IS NULL OR unblock_at > ?)`).run(now, now, now);
  const unblocked = db.prepare(`SELECT id FROM companies WHERE status = 'blocked' AND unblock_at IS NOT NULL AND unblock_at <= ?`).all(now) as { id: string }[];
  db.prepare(`UPDATE companies SET status='active', updated_at=? WHERE status = 'blocked' AND unblock_at IS NOT NULL AND unblock_at <= ?`).run(now, now);
  for (const company of blocked) broadcast(company.id, 'company.blocked');
  for (const company of unblocked) broadcast(company.id, 'company.unblocked');
  const warnings = db.prepare(`SELECT id FROM companies WHERE status='active' AND warning_at IS NOT NULL AND warning_at <= ? AND warning_notified_at IS NULL AND (block_at IS NULL OR warning_at < block_at)`).all(now) as { id: string }[];
  db.prepare(`UPDATE companies SET warning_notified_at=? WHERE status='active' AND warning_at IS NOT NULL AND warning_at <= ? AND warning_notified_at IS NULL AND (block_at IS NULL OR warning_at < block_at)`).run(now, now);
  for (const company of warnings) broadcast(company.id, 'company.warning');
}
setInterval(applySchedules, 15000).unref();

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'payment-control' }));
app.post('/api/auth/login', (req, res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos de acceso inválidos' });
  const admin = db.prepare('SELECT id,email,password_hash FROM admins WHERE email=?').get(parsed.data.email.toLowerCase()) as any;
  if (!admin || !bcrypt.compareSync(parsed.data.password, admin.password_hash)) return res.status(401).json({ error: 'Credenciales incorrectas' });
  const token = jwt.sign({ id: admin.id, email: admin.email }, jwtSecret, { expiresIn: '8h', issuer: 'payment-control' });
  res.json({ token, admin: { email: admin.email } });
});
app.get('/api/companies', auth, (_req, res) => { applySchedules(); res.json({ data: db.prepare('SELECT id,name,slug,api_key_last4,status,warning_message,warning_at,warning_notified_at,block_message,block_at,unblock_at,created_at,updated_at FROM companies ORDER BY created_at DESC').all() }); });
app.post('/api/companies', auth, (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2).max(120), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/).max(60) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Nombre o identificador inválido' });
  const key = `pc_live_${crypto.randomBytes(24).toString('hex')}`; const now = new Date().toISOString(); const id = crypto.randomUUID();
  try { db.prepare('INSERT INTO companies (id,name,slug,api_key_hash,api_key_last4,status,warning_message,block_message,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, parsed.data.name, parsed.data.slug, hashKey(key), key.slice(-4), 'active', 'Te avisamos que tu pago está próximo a vencer.', 'La cuenta está temporalmente bloqueada por falta de pago.', now, now); } catch { return res.status(409).json({ error: 'El identificador de empresa ya existe' }); }
  res.status(201).json({ company: companyById(id), apiKey: key, warning: 'Guarda esta clave ahora; no se volverá a mostrar.' });
});
app.post('/api/companies/:id/rotate-key', auth, (req, res) => {
  const id = String(req.params.id); const key = `pc_live_${crypto.randomBytes(24).toString('hex')}`;
  const result = db.prepare('UPDATE companies SET api_key_hash=?,api_key_last4=?,updated_at=? WHERE id=?').run(hashKey(key), key.slice(-4), new Date().toISOString(), id);
  if (!result.changes) return res.status(404).json({ error: 'Empresa no encontrada' });
  res.json({ company: companyById(id), apiKey: key, warning: 'La clave anterior dejó de funcionar. Guarda esta nueva clave ahora.' });
});
app.patch('/api/companies/:id/settings', auth, (req, res) => {
  const parsed = z.object({ warningMessage: z.string().trim().min(5).max(500), warningAt: z.string().datetime({ offset: true }).nullable(), blockMessage: z.string().trim().min(5).max(500), blockAt: z.string().datetime({ offset: true }).nullable(), unblockAt: z.string().datetime({ offset: true }).nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Mensaje o fechas inválidas' });
  if (parsed.data.blockAt && parsed.data.unblockAt && parsed.data.unblockAt <= parsed.data.blockAt) return res.status(400).json({ error: 'La fecha de desbloqueo debe ser posterior al bloqueo' });
  const id = String(req.params.id); const result = db.prepare('UPDATE companies SET warning_message=?,warning_at=?,warning_notified_at=NULL,block_message=?,block_at=?,unblock_at=?,updated_at=? WHERE id=?').run(parsed.data.warningMessage, parsed.data.warningAt, parsed.data.blockMessage, parsed.data.blockAt, parsed.data.unblockAt, new Date().toISOString(), id);
  if (!result.changes) return res.status(404).json({ error: 'Empresa no encontrada' }); applySchedules(); broadcast(id, 'company.settings.updated'); res.json({ company: companyById(id) });
});
for (const [action, status] of [['block', 'blocked'], ['unblock', 'active']] as const) app.post(`/api/companies/:id/${action}`, auth, (req, res) => { const id = String(req.params.id); const result = db.prepare('UPDATE companies SET status=?,updated_at=? WHERE id=?').run(status, new Date().toISOString(), id); if (!result.changes) return res.status(404).json({ error: 'Empresa no encontrada' }); broadcast(id, status === 'blocked' ? 'company.blocked' : 'company.unblocked'); res.json({ company: companyById(id) }); });

// El backend de cada cliente debe consultar esto antes de procesar solicitudes protegidas.
app.get('/api/v1/tenant/status', (req, res) => {
  applySchedules();
  const key = req.headers['x-company-api-key'];
  if (typeof key !== 'string' || !key.startsWith('pc_live_')) return res.status(401).json({ allowed: false, code: 'INVALID_CREDENTIALS' });
  const company = db.prepare('SELECT id,name,slug,status,warning_message,warning_at,block_message,block_at FROM companies WHERE api_key_hash=?').get(hashKey(key)) as any;
  if (!company) return res.status(401).json({ allowed: false, code: 'INVALID_CREDENTIALS' });
  if (company.status === 'blocked') return res.status(423).json({ allowed: false, code: 'ACCOUNT_BLOCKED', message: company.block_message, modal: { type: 'blocked', title: 'Acceso bloqueado', message: company.block_message, canContinue: false } });
  const warningDue = company.warning_at && new Date(company.warning_at) <= new Date() && (!company.block_at || company.warning_at < company.block_at);
  res.json({ allowed: true, company: { id: company.id, name: company.name, slug: company.slug }, ...(warningDue ? { warning: { type: 'warning', title: 'Aviso de pago', message: company.warning_message, canContinue: true } } : {}) });
});
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => { console.error(err); res.status(500).json({ error: 'Error interno del servidor' }); });
const wss = new WebSocketServer({ noServer: true });
httpServer.on('upgrade', (request, socket, head) => {
  if (request.url !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(request, socket, head, (client) => wss.emit('connection', client));
});
wss.on('connection', (client) => {
  let companyId: string | undefined;
  const cleanup = () => { if (companyId) { sockets.get(companyId)?.delete(client); if (!sockets.get(companyId)?.size) sockets.delete(companyId); } };
  client.on('message', (raw) => {
    try {
      const data = JSON.parse(raw.toString());
      if (data.type !== 'authenticate' || typeof data.apiKey !== 'string') return client.close(1008, 'Autenticación requerida');
      const company = db.prepare('SELECT id,name,slug,status,block_message FROM companies WHERE api_key_hash=?').get(hashKey(data.apiKey)) as any;
      if (!company) return client.close(1008, 'Credenciales inválidas');
      const id = String(company.id); companyId = id; if (!sockets.has(id)) sockets.set(id, new Set()); sockets.get(id)!.add(client);
      client.send(JSON.stringify({ event: 'connection.ready', allowed: company.status === 'active', company: { id: company.id, name: company.name, slug: company.slug }, message: company.block_message }));
    } catch { client.close(1003, 'Mensaje inválido'); }
  });
  client.on('close', cleanup); client.on('error', cleanup);
});
httpServer.listen(port, () => console.log(`Payment Control escuchando en http://localhost:${port}`));
