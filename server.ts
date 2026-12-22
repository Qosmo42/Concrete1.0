import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type { CollectionName, DatabaseSchema } from './src/types/models';
import { createInitialDatabase } from './src/lib/defaultData';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'cremastamp-db.json');

const VALID_COLLECTIONS = new Set<CollectionName>([
  'users',
  'cafes',
  'cafeSettings',
  'categories',
  'menuItems',
  'orders',
  'customers',
  'loyaltyCards',
  'stampRequests',
  'loyaltyRewards',
  'redemptions',
  'redemptionRequests',
  'expenses',
  'purchases',
  'inventory',
  'suppliers',
  'payments',
  'reviewSuggestions',
  'subscriptions',
  'notifications',
  'supportTickets',
  'staffMembers',
]);

/**
 * Safely reads public Firebase Web App SDK credentials from server environment secrets.
 * Supports:
 * 1. VITE_FIREBASE_* variables
 * 2. FIREBASE_* variables
 * 3. JSON secret in FIREBASE_CONFIG or FIREBASE_SDK_CONFIG or FIREBASE_WEB_CONFIG
 */
function resolveFirebasePublicConfig() {
  const jsonCandidate =
    process.env.FIREBASE_CONFIG ||
    process.env.FIREBASE_SDK_CONFIG ||
    process.env.FIREBASE_WEB_CONFIG ||
    process.env.VITE_FIREBASE_CONFIG;

  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate) as Record<string, string>;
      if (parsed.apiKey && parsed.projectId) {
        return {
          apiKey: parsed.apiKey,
          authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
          projectId: parsed.projectId,
          storageBucket: parsed.storageBucket || `${parsed.projectId}.appspot.com`,
          messagingSenderId: parsed.messagingSenderId || '',
          appId: parsed.appId || '',
          measurementId: parsed.measurementId || '',
        };
      }
    } catch {
      // ignore invalid JSON secret
    }
  }

  const apiKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '';
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';
  const authDomain =
    process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    process.env.FIREBASE_AUTH_DOMAIN ||
    (projectId ? `${projectId}.firebaseapp.com` : '');
  const storageBucket =
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    process.env.FIREBASE_STORAGE_BUCKET ||
    (projectId ? `${projectId}.appspot.com` : '');
  const messagingSenderId =
    process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    process.env.FIREBASE_MESSAGING_SENDER_ID ||
    '';
  const appId = process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID || '';
  const measurementId =
    process.env.VITE_FIREBASE_MEASUREMENT_ID || process.env.FIREBASE_MEASUREMENT_ID || '';

  if (apiKey && projectId && appId) {
    return {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
      measurementId,
    };
  }
  return null;
}

function loadDatabase(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const defaults = createInitialDatabase();
    // Preserve all existing collections without overwriting or resetting user data
    const merged: DatabaseSchema = {
      users: parsed.users ?? defaults.users,
      cafes: parsed.cafes ?? defaults.cafes,
      cafeSettings: parsed.cafeSettings ?? defaults.cafeSettings,
      categories: parsed.categories ?? defaults.categories,
      menuItems: parsed.menuItems ?? defaults.menuItems,
      orders: parsed.orders ?? defaults.orders,
      customers: parsed.customers ?? defaults.customers,
      loyaltyCards: parsed.loyaltyCards ?? defaults.loyaltyCards,
      stampRequests: parsed.stampRequests ?? defaults.stampRequests,
      loyaltyRewards: parsed.loyaltyRewards ?? defaults.loyaltyRewards,
      redemptions: parsed.redemptions ?? defaults.redemptions,
      redemptionRequests: parsed.redemptionRequests ?? defaults.redemptionRequests,
      expenses: parsed.expenses ?? defaults.expenses,
      purchases: parsed.purchases ?? defaults.purchases,
      inventory: parsed.inventory ?? defaults.inventory,
      suppliers: parsed.suppliers ?? defaults.suppliers,
      payments: parsed.payments ?? defaults.payments,
      reviewSuggestions: parsed.reviewSuggestions ?? defaults.reviewSuggestions,
      subscriptions: parsed.subscriptions ?? defaults.subscriptions,
      notifications: parsed.notifications ?? defaults.notifications,
      supportTickets: parsed.supportTickets ?? defaults.supportTickets,
      staffMembers: parsed.staffMembers ?? defaults.staffMembers,
    };
    return merged;
  } catch {
    const fallback = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

let db: DatabaseSchema = loadDatabase();

function saveDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

// SSE subscribers for real-time synchronization across tabs & devices
const sseClients = new Set<express.Response>();

function broadcastChange(collection: string, docId?: string) {
  const payload = JSON.stringify({ collection, docId, timestamp: new Date().toISOString() });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Server-side admin login verification (keeps admin password out of client JS bundle)
  app.post('/api/auth/login-admin', (req, res) => {
    const emailRaw = String(req.body?.email || '').trim().toLowerCase();
    const passRaw = String(req.body?.password || '');
    const expectedEmail = (process.env.ADMIN_EMAIL || 'vivekchoudhary5606@gmail.com').trim().toLowerCase();
    const expectedPass = process.env.ADMIN_PASSWORD || 'monu5454';

    const emailMatch =
      emailRaw.length === expectedEmail.length &&
      crypto.timingSafeEqual(Buffer.from(emailRaw), Buffer.from(expectedEmail));
    const passMatch =
      passRaw.length === expectedPass.length &&
      crypto.timingSafeEqual(Buffer.from(passRaw), Buffer.from(expectedPass));

    if (!emailMatch || !passMatch) {
      return res.json({ matched: false });
    }

    return res.json({
      matched: true,
      user: {
        id: 'admin_cremastamp',
        name: 'Platform Admin',
        email: expectedEmail,
        phone: '',
        role: 'super_admin',
        active: true,
        createdAt: new Date().toISOString(),
      },
    });
  });

  // Expose public Firebase Web App config read from server Secrets (never exposes private keys)
  app.get('/api/config/firebase', (_req, res) => {
    const cfg = resolveFirebasePublicConfig();
    if (!cfg) {
      return res.json({ configured: false });
    }
    return res.json({ configured: true, config: cfg });
  });

  // Real-time SSE endpoint
  app.get('/api/db/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ connected: true })}\n\n`);
    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Read single collection (optionally filtered by cafeId)
  app.get('/api/db/:collection', (req, res) => {
    const collection = req.params.collection as CollectionName;
    if (!VALID_COLLECTIONS.has(collection)) {
      return res.status(400).json({ error: `Invalid collection: ${collection}` });
    }
    const cafeId = req.query.cafeId as string | undefined;
    const list = db[collection] as unknown as Record<string, unknown>[];
    const result = cafeId
      ? list.filter((item) => item.cafeId === cafeId || (collection === 'cafes' && item.id === cafeId))
      : list;
    return res.json({ data: result });
  });

  // Read single document by ID
  app.get('/api/db/:collection/:id', (req, res) => {
    const collection = req.params.collection as CollectionName;
    if (!VALID_COLLECTIONS.has(collection)) {
      return res.status(400).json({ error: `Invalid collection: ${collection}` });
    }
    const list = db[collection] as unknown as Record<string, unknown>[];
    const doc = list.find((item) => item.id === req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    return res.json({ data: doc });
  });

  // Upsert document (Create or Update without overwriting other records)
  app.put('/api/db/:collection/:id', (req, res) => {
    const collection = req.params.collection as CollectionName;
    if (!VALID_COLLECTIONS.has(collection)) {
      return res.status(400).json({ error: `Invalid collection: ${collection}` });
    }
    const id = req.params.id;
    const body = req.body as Record<string, unknown>;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    const list = db[collection] as unknown as Record<string, unknown>[];
    const idx = list.findIndex((item) => item.id === id);

    // Duplicate prevention for stampRequests
    if (collection === 'stampRequests' && idx === -1) {
      const dup = list.find(
        (item) => item.cafeId === body.cafeId && item.orderId === body.orderId
      );
      if (dup) {
        return res.status(409).json({
          error: 'A loyalty stamp has already been requested for this order.',
        });
      }
    }

    const now = new Date().toISOString();
    const record = {
      ...(idx >= 0 ? list[idx] : {}),
      ...body,
      id,
      updatedAt: now,
      createdAt: (idx >= 0 ? list[idx].createdAt : body.createdAt) || now,
    };

    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }

    saveDatabase();
    broadcastChange(collection, id);
    return res.json({ data: record });
  });

  // Patch partial fields on a document
  app.patch('/api/db/:collection/:id', (req, res) => {
    const collection = req.params.collection as CollectionName;
    if (!VALID_COLLECTIONS.has(collection)) {
      return res.status(400).json({ error: `Invalid collection: ${collection}` });
    }
    const id = req.params.id;
    const list = db[collection] as unknown as Record<string, unknown>[];
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const updated = {
      ...list[idx],
      ...req.body,
      id,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    saveDatabase();
    broadcastChange(collection, id);
    return res.json({ data: updated });
  });

  // Delete single document
  app.delete('/api/db/:collection/:id', (req, res) => {
    const collection = req.params.collection as CollectionName;
    if (!VALID_COLLECTIONS.has(collection)) {
      return res.status(400).json({ error: `Invalid collection: ${collection}` });
    }
    const id = req.params.id;
    const list = db[collection] as unknown as Record<string, unknown>[];
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Document not found' });
    }
    list.splice(idx, 1);
    saveDatabase();
    broadcastChange(collection, id);
    return res.json({ deleted: true, id });
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    const firebaseReady = Boolean(resolveFirebasePublicConfig());
    res.json({ ok: true, firebaseConfigured: firebaseReady, cafes: db.cafes.length, orders: db.orders.length });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CremaStamp server running at http://localhost:${PORT}`);
  });
}

startServer();
