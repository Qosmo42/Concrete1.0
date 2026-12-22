import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { runAgent } from './agent/agentEngine.js';
import { extractCardDetails } from './agent/cardLearner.js';
import { BANK_KNOWLEDGE } from './agent/knowledgeBase.js';
import {
  loadPolicyData,
  getMemoryOverview,
  getBankMemoryDetail,
  comparePartner,
  simulateTransfer,
  optimizePortfolio,
  validatePolicies,
} from './agent/pointsOptimizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);
const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();
app.use(express.json({ limit: '25mb' }));

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function fetchUserLearnedCards(uid) {
  const snap = await db.collection('learned_cards').where('ownerId', '==', uid).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

async function fetchUserProfile(uid) {
  try {
    const snap = await db.collection('user_profiles').doc(uid).get();
    return snap.exists ? snap.data() : null;
  } catch {
    return null;
  }
}

app.get('/api/health', (_req, res) => {
  const data = loadPolicyData([]);
  const validation = validatePolicies(data);
  res.json({
    status: 'ok',
    service: 'milespilot-points-agent',
    version: '2.0.0',
    assimilatedBanks: Object.values(BANK_KNOWLEDGE).map((b) => b.bankName),
    partnersCount: Object.keys(data.partners || {}).length,
    policyStoreValid: validation.ok,
    serverGeminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    serverSeatsAeroConfigured: Boolean((process.env.SEATS_AERO_API_KEY || process.env.SEATS_AERO_PRO_KEY || '').trim()),
  });
});

/* ---------------- Agent Memory Explorer APIs ---------------- */

app.get('/api/memory', requireAuth, async (req, res) => {
  try {
    const learnedCards = await fetchUserLearnedCards(req.user.uid);
    const data = loadPolicyData(learnedCards);
    const overview = getMemoryOverview(data, learnedCards);
    res.json({ ...overview, learnedCards });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/memory/partner', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const effectiveDate = String(req.query.effectiveDate || '').trim() || null;
    if (!q) return res.json({ query: '', matches: [] });
    const learnedCards = await fetchUserLearnedCards(req.user.uid);
    const data = loadPolicyData(learnedCards);
    res.json(comparePartner(data, q, { effectiveDate }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/memory/:bankId', requireAuth, async (req, res) => {
  try {
    const learnedCards = await fetchUserLearnedCards(req.user.uid);
    const data = loadPolicyData(learnedCards);
    const detail = getBankMemoryDetail(data, req.params.bankId, learnedCards);
    if (detail.error) return res.status(404).json(detail);
    res.json(detail);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------- User Saved Portfolio Profile APIs ---------------- */

app.get('/api/profile', requireAuth, async (req, res) => {
  try {
    const profile = await fetchUserProfile(req.user.uid);
    res.json({
      profile: profile || {
        ownerId: req.user.uid,
        homeAirports: '',
        holdings: [],
        existingLoyaltyBalances: '',
        preferences: '',
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/profile', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const holdings = Array.isArray(body.holdings)
      ? body.holdings
          .filter((h) => h && h.bank && h.card)
          .slice(0, 20)
          .map((h) => ({
            bank: String(h.bank).slice(0, 60),
            card: String(h.card).slice(0, 80),
            points: Math.max(0, Math.floor(Number(h.points) || 0)),
            usedGroupA: Math.max(0, Math.floor(Number(h.usedGroupA) || 0)),
            usedGroupB: Math.max(0, Math.floor(Number(h.usedGroupB) || 0)),
            usedMonth: Math.max(0, Math.floor(Number(h.usedMonth) || 0)),
          }))
      : [];

    const docData = {
      ownerId: req.user.uid,
      homeAirports: String(body.homeAirports || '').trim().slice(0, 200),
      holdings,
      existingLoyaltyBalances: String(body.existingLoyaltyBalances || '').trim().slice(0, 1500),
      preferences: String(body.preferences || '').trim().slice(0, 2000),
      updatedAt: new Date().toISOString(),
    };
    await db.collection('user_profiles').doc(req.user.uid).set(docData, { merge: true });
    res.json({ profile: docData });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------- Direct Deterministic Optimizer API ---------------- */

app.post('/api/optimizer/simulate', requireAuth, async (req, res) => {
  try {
    const learnedCards = await fetchUserLearnedCards(req.user.uid);
    const data = loadPolicyData(learnedCards);
    const body = req.body || {};
    if (body.mode === 'optimize') {
      return res.json(optimizePortfolio(data, body));
    }
    return res.json(simulateTransfer(data, body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ---------------- Conversations APIs ---------------- */

app.get('/api/conversations', requireAuth, async (req, res) => {
  try {
    const snap = await db
      .collection('conversations')
      .where('ownerId', '==', req.user.uid)
      .get();
    const items = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    res.json({ conversations: items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/conversations', requireAuth, async (req, res) => {
  try {
    const now = new Date().toISOString();
    const title = (req.body?.title || 'New Conversation').slice(0, 180);
    const ref = await db.collection('conversations').add({
      ownerId: req.user.uid,
      title,
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ id: ref.id, ownerId: req.user.uid, title, createdAt: now, updatedAt: now });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const convRef = db.collection('conversations').doc(req.params.id);
    const convSnap = await convRef.get();
    if (!convSnap.exists) return res.status(404).json({ error: 'Conversation not found' });
    if (convSnap.data().ownerId !== req.user.uid) return res.status(403).json({ error: 'Forbidden' });
    const title = String(req.body?.title || '').trim().slice(0, 180);
    if (!title) return res.status(400).json({ error: 'title is required' });
    const updatedAt = new Date().toISOString();
    await convRef.update({ title, updatedAt });
    res.json({ id: convRef.id, ...convSnap.data(), title, updatedAt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const convRef = db.collection('conversations').doc(req.params.id);
    const convSnap = await convRef.get();
    if (!convSnap.exists) return res.status(404).json({ error: 'Conversation not found' });
    if (convSnap.data().ownerId !== req.user.uid) return res.status(403).json({ error: 'Forbidden' });

    const msgSnap = await db
      .collection('messages')
      .where('ownerId', '==', req.user.uid)
      .where('conversationId', '==', req.params.id)
      .get();

    const batch = db.batch();
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(convRef);
    await batch.commit();

    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  try {
    const convSnap = await db.collection('conversations').doc(req.params.id).get();
    if (!convSnap.exists) return res.status(404).json({ error: 'Conversation not found' });
    if (convSnap.data().ownerId !== req.user.uid) return res.status(403).json({ error: 'Forbidden' });
    const msgSnap = await db
      .collection('messages')
      .where('ownerId', '==', req.user.uid)
      .where('conversationId', '==', req.params.id)
      .get();
    const messages = msgSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------- Shared Chat Preparation Helper ---------------- */

async function prepareChatContext(req) {
  const { conversationId, prompt, attachments = [] } = req.body || {};
  const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 12000) : '';
  const safeAttachments = Array.isArray(attachments) ? attachments.slice(0, 5) : [];

  if (!cleanPrompt && safeAttachments.length === 0) {
    const e = new Error('prompt or attachment is required');
    e.status = 400;
    throw e;
  }
  if (!conversationId) {
    const e = new Error('conversationId is required');
    e.status = 400;
    throw e;
  }

  const convRef = db.collection('conversations').doc(conversationId);
  const convSnap = await convRef.get();
  if (!convSnap.exists) {
    const e = new Error('Conversation not found');
    e.status = 404;
    throw e;
  }
  if (convSnap.data().ownerId !== req.user.uid) {
    const e = new Error('Forbidden');
    e.status = 403;
    throw e;
  }

  const [histSnap, learnedCards, userProfile] = await Promise.all([
    db
      .collection('messages')
      .where('ownerId', '==', req.user.uid)
      .where('conversationId', '==', conversationId)
      .get(),
    fetchUserLearnedCards(req.user.uid),
    fetchUserProfile(req.user.uid),
  ]);

  const nowUser = new Date().toISOString();
  const displayPrompt =
    cleanPrompt || `Please analyze the attached file(s): ${safeAttachments.map((a) => a.name || 'file').join(', ')}`;
  const storedUserContent = safeAttachments.length
    ? `${displayPrompt}\n\n[Attached: ${safeAttachments.map((a) => a.name || 'file').join(', ')}]`
    : displayPrompt;

  await db.collection('messages').add({
    ownerId: req.user.uid,
    conversationId,
    role: 'user',
    content: storedUserContent.slice(0, 29500),
    createdAt: nowUser,
  });

  const history = histSnap.docs
    .map((d) => d.data())
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  return {
    conversationId,
    convRef,
    convData: convSnap.data(),
    prompt: displayPrompt,
    attachments: safeAttachments,
    history,
    learnedCards,
    userProfile,
    seatsAeroApiKey: String(req.headers['x-seatsaero-key'] || ''),
    geminiApiKey: String(req.headers['x-gemini-key'] || ''),
    preferredModel: String(req.headers['x-gemini-model'] || ''),
  };
}

async function persistAssistantMessage(ctx, result, uid) {
  const nowBot = new Date().toISOString();
  const botMsg = {
    ownerId: uid,
    conversationId: ctx.conversationId,
    role: 'assistant',
    content: String(result.reply || '').slice(0, 29500),
    createdAt: nowBot,
    ...(result.model ? { model: result.model } : {}),
    ...(Array.isArray(result.toolCalls) && result.toolCalls.length
      ? {
          toolCalls: result.toolCalls.slice(0, 30).map((t) => ({
            name: String(t.name || ''),
            summary: String(t.summary || '').slice(0, 140),
            ok: Boolean(t.ok),
            durationMs: Number(t.durationMs || 0),
          })),
        }
      : {}),
  };
  const botRef = await db.collection('messages').add(botMsg);

  const updatePayload = { updatedAt: nowBot };
  if (ctx.convData.title === 'New Conversation') {
    updatePayload.title = ctx.prompt.slice(0, 60) + (ctx.prompt.length > 60 ? '...' : '');
  }
  await ctx.convRef.update(updatePayload);
  return { id: botRef.id, ...botMsg };
}

/* ---------------- SSE Streaming Chat Endpoint (Primary) ---------------- */

app.post('/api/agent/chat/stream', requireAuth, async (req, res) => {
  let ctx;
  try {
    ctx = await prepareChatContext(req);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  const sendEvent = (eventName, payload) => {
    if (res.writableEnded) return;
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  // Keep Cloud Run / proxy connections alive during multi-step tool runs
  const keepalive = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive\n\n');
  }, 15000);

  res.on('close', () => {
    clearInterval(keepalive);
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const result = await runAgent({
      prompt: ctx.prompt,
      history: ctx.history,
      learnedCards: ctx.learnedCards,
      userProfile: ctx.userProfile,
      attachments: ctx.attachments,
      seatsAeroApiKey: ctx.seatsAeroApiKey,
      geminiApiKey: ctx.geminiApiKey,
      preferredModel: ctx.preferredModel,
      signal: abortController.signal,
      onEvent: (type, payload) => sendEvent(type, payload),
    });

    if (abortController.signal.aborted) {
      clearInterval(keepalive);
      if (!res.writableEnded) res.end();
      return;
    }

    const savedMsg = await persistAssistantMessage(ctx, result, req.user.uid);
    sendEvent('done', {
      message: savedMsg,
      model: result.model,
      toolCalls: result.toolCalls,
      clarifyingQuestions: result.clarifyingQuestions,
      searchSources: result.searchSources,
    });
  } catch (err) {
    sendEvent('error', { error: err instanceof Error ? err.message : String(err) });
  } finally {
    clearInterval(keepalive);
    if (!res.writableEnded) res.end();
  }
});

/* ---------------- Non-Streaming Chat Endpoint (Backward Compatible) ---------------- */

app.post('/api/agent/chat', requireAuth, async (req, res) => {
  try {
    const ctx = await prepareChatContext(req);
    const result = await runAgent({
      prompt: ctx.prompt,
      history: ctx.history,
      learnedCards: ctx.learnedCards,
      userProfile: ctx.userProfile,
      attachments: ctx.attachments,
      seatsAeroApiKey: ctx.seatsAeroApiKey,
      geminiApiKey: ctx.geminiApiKey,
      preferredModel: ctx.preferredModel,
    });
    const savedMsg = await persistAssistantMessage(ctx, result, req.user.uid);
    res.json({
      message: savedMsg,
      model: result.model,
      toolCalls: result.toolCalls,
      clarifyingQuestions: result.clarifyingQuestions,
      searchSources: result.searchSources,
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

/* ---------------- Learned Cards APIs ---------------- */

app.get('/api/cards', requireAuth, async (req, res) => {
  try {
    const learnedCards = await fetchUserLearnedCards(req.user.uid);
    res.json({
      builtInBanks: ['Axis Bank (27 partners)', 'HSBC Bank (20 partners)', 'HDFC Bank (22 partners)'],
      learnedCards,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cards/learn', requireAuth, async (req, res) => {
  try {
    const { url, urls, documentText, files, bankName, cardName, recursive = true } = req.body || {};
    const geminiApiKey = String(req.headers['x-gemini-key'] || '');
    const extracted = await extractCardDetails({
      url,
      urls,
      documentText,
      files,
      bankName,
      cardName,
      recursive: Boolean(recursive),
      geminiApiKey,
    });

    const now = new Date().toISOString();
    const docData = {
      ownerId: req.user.uid,
      bankName: extracted.bankName.slice(0, 100),
      cardName: extracted.cardName.slice(0, 120),
      sourceUrl: extracted.sourceUrl.slice(0, 1000),
      summary: extracted.summary.slice(0, 19800),
      createdAt: now,
    };
    const ref = await db.collection('learned_cards').add(docData);
    res.status(201).json({
      card: { id: ref.id, ...docData },
      partnersExtracted: extracted.partnersExtracted,
      extractionMethod: extracted.extractionMethod,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/cards/:id', requireAuth, async (req, res) => {
  try {
    const cardRef = db.collection('learned_cards').doc(req.params.id);
    const snap = await cardRef.get();
    if (!snap.exists) return res.status(404).json({ error: 'Card not found' });
    if (snap.data().ownerId !== req.user.uid) return res.status(403).json({ error: 'Forbidden' });
    await cardRef.delete();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`MilesPilot v2 server listening on http://${host}:${port}`);
});
server.requestTimeout = 300000;
server.headersTimeout = 305000;
