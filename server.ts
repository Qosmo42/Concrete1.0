import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SYSTEM_PROMPT =
  'You are DRFT AI, a helpful assistant for Indian users. Reply in the same language the user writes in: English, Hindi, Hinglish or any Indian language. For coding, give clean code in code blocks with a short explanation. Be honest, never claim you made an image, video or song.';

const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY_MESSAGES = 20;
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 15; // per IP per minute

const ipBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipBuckets.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipBuckets.set(ip, recent);
  if (ipBuckets.size > 5000) {
    for (const [k, list] of ipBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
        ipBuckets.delete(k);
      }
    }
  }
  return false;
}

interface ResolvedModelConfig {
  model: string;
  thinkingLevel?: 'low' | 'medium' | 'high';
}

function resolveGeminiModel(drftModel: unknown): ResolvedModelConfig {
  if (drftModel === 'drft-1') {
    return { model: 'gemini-3.5-flash-lite' };
  }
  if (drftModel === 'drft-galaxy') {
    return { model: 'gemini-helium', thinkingLevel: 'high' };
  }
  return { model: 'gemini-helium', thinkingLevel: 'low' };
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

function sanitizeMessages(raw: unknown): { ok: true; messages: IncomingMessage[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'Please enter a message.' };
  }
  const sliced = raw.slice(-MAX_HISTORY_MESSAGES);
  const cleaned: IncomingMessage[] = [];

  for (const item of sliced) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'assistant' ? 'assistant' : obj.role === 'user' ? 'user' : null;
    if (!role || typeof obj.content !== 'string') continue;
    const text = obj.content.trim();
    if (!text) continue;
    cleaned.push({ role, content: text });
  }

  if (cleaned.length === 0) {
    return { ok: false, error: 'Please enter a message.' };
  }

  const last = cleaned[cleaned.length - 1];
  if (last.role !== 'user') {
    return { ok: false, error: 'Last message must be from the user.' };
  }
  if (last.content.length > MAX_MESSAGE_CHARS) {
    return { ok: false, error: `Message is too long. Maximum is ${MAX_MESSAGE_CHARS} characters.` };
  }

  const bounded = cleaned.map((m, idx) =>
    idx < cleaned.length - 1 && m.content.length > MAX_MESSAGE_CHARS
      ? { role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }
      : m
  );

  return { ok: true, messages: bounded };
}

function extractErrorInfo(err: unknown): { status: number; message: string } {
  const rec = err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
  const rawStatus = typeof rec.status === 'number' ? rec.status : typeof rec.code === 'number' ? rec.code : 0;
  const rawMessage = typeof rec.message === 'string' ? rec.message : '';
  return { status: rawStatus, message: rawMessage };
}

async function callGemini(
  apiKey: string,
  config: ResolvedModelConfig,
  messages: IncomingMessage[]
): Promise<{ status: number; reply?: string; error?: string }> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const input =
    messages.length === 1
      ? messages[0].content
      : messages.map((m) => ({
          type: m.role === 'assistant' ? ('model_output' as const) : ('user_input' as const),
          content: [{ type: 'text' as const, text: m.content }],
        }));

  try {
    const interaction = await ai.interactions.create({
      model: config.model,
      input,
      system_instruction: SYSTEM_PROMPT,
      ...(config.thinkingLevel ? { generation_config: { thinking_level: config.thinkingLevel } } : {}),
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return { status: 502, error: 'Server busy, try again in a minute.' };
    }
    return { status: 200, reply };
  } catch (err) {
    const { status, message } = extractErrorInfo(err);
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
      return {
        status: status === 403 ? 403 : 401,
        error: 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.',
      };
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
      return { status: 429, error: 'Server busy or quota reached, try again in a minute.' };
    }
    if (status === 404 || /NOT_FOUND/i.test(message)) {
      return { status: 404, error: 'Selected AI model is currently unavailable.' };
    }
    if (status === 400) {
      return { status: 400, error: 'Could not process this request. Please shorten or rephrase your message.' };
    }
    return { status: 502, error: 'Server busy, try again in a minute.' };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const keyPresent = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({ ok: true, keyPresent });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Server busy, try again in a minute.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini API key is not added in Secrets yet.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const validation = sanitizeMessages(body.messages);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const config = resolveGeminiModel(body.model);

    let result = await callGemini(apiKey, config, validation.messages);
    if (result.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      result = await callGemini(apiKey, config, validation.messages);
    }

    if (result.status !== 200 || !result.reply) {
      res.status(result.status).json({ error: result.error || 'Server busy, try again in a minute.' });
      return;
    }

    res.json({ reply: result.reply, model: config.model });
  });

  // Mount Vite middleware in dev, or serve dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                );
            }
            return null;
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    const present = Boolean(process.env.GEMINI_API_KEY?.trim()) ? 'yes' : 'no';
    console.log(`DRFT AI server listening on http://0.0.0.0:${PORT} (Gemini key present: ${present})`);
  });
}

void startServer();
