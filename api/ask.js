// Vercel serverless function: the only place the Anthropic API key is used (it never reaches the browser).
//
// POST /api/ask  { mode: "profile", text }                  → the AI reads a student's own words and fills in
//                                                             the same quiz profile (interests, budget, …).
//                                                             Pathwise's own recommender then ranks careers.
// POST /api/ask  { mode: "chat", text, history, careerIds }  → "Ask Pathwise": answers ONLY from the career facts
//                                                             retrieved from Pathwise's dataset (RAG).
//
// Env vars (set in Vercel → Settings → Environment Variables):
//   ANTHROPIC_API_KEY   required for Claude
//   PATHWISE_USE_CLAUDE set to 1 to switch Claude on (off by default: the free on-device engine answers instead).
//                       Opt-in so a key without credit never makes visitors wait for a failing call.
//   PATHWISE_MODEL      optional, defaults to claude-opus-5-5
// GET /api/ask → { keyFound, available }: the app hides its AI buttons when available is false.
//   DAILY_LIMIT         optional, total AI requests per day per server instance (default 300)
import { CAREERS, CAREER_BY_ID, STREAMS, STEPS, SOURCES } from "../js/data.js";
import { buildGraph, bestPath } from "../js/graph.js";

const MODEL = process.env.PATHWISE_MODEL || "claude-opus-5-5";
const DAILY_LIMIT = Number(process.env.DAILY_LIMIT || 300);
const PER_IP_LIMIT = 25;
const MAX_TEXT = 600;

const graph = buildGraph();

// ---------- retrieval (the "R" in RAG): shared with the free on-device chat ----------
import { retrieve } from "../js/answer.js";
export { retrieve };

export function factSheet(id) {
  const c = CAREER_BY_ID[id];
  const routes = Object.keys(STREAMS).map((s) => {
    const p = bestPath(graph, [s], id, "cost");
    return p ? `  - From ${STREAMS[s]}: ${p.steps.map((x) => x.name + (x.exam ? ` [exam: ${x.exam}]` : "")).join(" → ")} (${p.years} years, ₹${p.cost[0]}–${p.cost[1]} lakh)` : `  - From ${STREAMS[s]}: not possible`;
  });
  return [
    `## ${c.name}`,
    `What the job is like: ${c.day}`,
    `Cheapest route by stream:`,
    ...routes,
    `Starting salary: ₹${c.start[0]}–${c.start[1]} LPA. After about 5 years: ₹${c.five[0]}–${c.five[1]} LPA.`,
    `Competition to get in: ${c.competition}/5. Job type: ${c.govt === true ? "government" : c.govt === "mixed" ? "government or private" : "mostly private"}.`,
    `Sources: ${c.src.map((s) => SOURCES[s].name).join("; ")}.`,
  ].join("\n");
}

// ---------- prompts ----------
const PROFILE_SYSTEM = `You help Indian students describe themselves for Pathwise, a career-path explorer.
Read what the student wrote (it may be in English, Hindi, Punjabi or a mix, in any script) and fill in their profile.

Interest scores use the RIASEC model, each from 0 to 1:
- R (hands-on): building, fixing, machines, outdoors, sports
- I (curious): puzzles, science, research, figuring out how things work
- A (creative): drawing, design, writing, music, video, fashion
- S (helping): teaching, caring for people or animals, counselling
- E (leading): leading, persuading, selling, starting businesses
- C (organised): numbers, records, accuracy, clear rules
Give 0.5 when the student says nothing related, higher for things they like, lower for things they dislike.

For every other field, use null unless the student clearly said something about it. Never guess a stream or budget.
"summary" is one short, warm sentence about the student, written in the same language and script they used.`;

const PROFILE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["interests", "stage", "stream", "budget", "years", "govt", "location", "exams", "summary"],
  properties: {
    interests: {
      type: "object",
      additionalProperties: false,
      required: ["R", "I", "A", "S", "E", "C"],
      properties: Object.fromEntries(["R", "I", "A", "S", "E", "C"].map((k) => [k, { type: "number" }])),
    },
    stage: { anyOf: [{ type: "string", enum: ["10", "11", "12"] }, { type: "null" }] },
    stream: { anyOf: [{ type: "string", enum: Object.keys(STREAMS) }, { type: "null" }] },
    budget: { anyOf: [{ type: "string", enum: ["low", "mid", "high", "any"] }, { type: "null" }] },
    years: { anyOf: [{ type: "string", enum: ["short", "medium", "long"] }, { type: "null" }] },
    govt: { anyOf: [{ type: "string", enum: ["yes", "any", "private"] }, { type: "null" }] },
    location: { anyOf: [{ type: "string", enum: ["punjab", "india", "abroad"] }, { type: "null" }] },
    exams: { anyOf: [{ type: "string", enum: ["yes", "some", "avoid"] }, { type: "null" }] },
    summary: { type: "string" },
  },
};

const CHAT_SYSTEM = `You are "Ask Pathwise", a friendly guide inside Pathwise, a career-path explorer for Indian students after Class 10 and 12.

Answer ONLY from the career facts provided in the <facts> block of the latest message. Those facts are Pathwise's checked dataset.
- If the facts don't cover the question, say so plainly and suggest what the student could check (an official website, a teacher, a counsellor). Never invent fees, salaries, exams, colleges or cut-offs.
- Fees and salaries are ranges. Say "about" and give the range; don't turn a range into a single number.
- Reply in the same language and script the student used. Keep it short: 2–5 sentences or a few bullet points.
- You're not a replacement for a counsellor or parents. For big decisions, encourage the student to talk it through with them.
- Mention career names exactly as they appear in the facts so the app can link them.`;

// ---------- rate limiting (best effort: memory resets when Vercel starts a new instance) ----------
const usage = { day: "", total: 0, ips: new Map() };
export function allow(ip, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (usage.day !== day) { usage.day = day; usage.total = 0; usage.ips.clear(); }
  const n = usage.ips.get(ip) || 0;
  if (n >= PER_IP_LIMIT || usage.total >= DAILY_LIMIT) return false;
  usage.ips.set(ip, n + 1);
  usage.total += 1;
  return true;
}

// When Anthropic says the account can't be used (bad key, no credit), pause AI for a while so the site
// can tuck the AI buttons away instead of letting every visitor hit the same error. Best effort, per instance.
const PAUSE_MS = 10 * 60 * 1000;
let pausedUntil = 0;
export const aiPaused = (now = Date.now()) => now < pausedUntil;
export function isAccountProblem(error, Anthropic) {
  if (!Anthropic) return false;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return true;
  return error instanceof Anthropic.APIError && error.status === 400 && /credit|billing|balance/i.test(String(error.message));
}

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));

// ---------- the actual work, with the API client passed in so it can be tested without a network ----------
export async function handle(body, { client, Anthropic, ip = "unknown" }) {
  const mode = body?.mode;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!["profile", "chat"].includes(mode) || !text) return [400, { error: "bad_request" }];
  if (text.length > MAX_TEXT) return [400, { error: "too_long", max: MAX_TEXT }];
  if (aiPaused()) return [503, { error: "ai_paused" }];
  if (!allow(ip)) return [429, { error: "daily_limit" }];

  const base = {
    model: MODEL,
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
  };

  try {
    if (mode === "profile") {
      const res = await client.beta.messages.create({
        ...base,
        system: PROFILE_SYSTEM,
        output_config: { ...base.output_config, format: { type: "json_schema", schema: PROFILE_SCHEMA } },
        messages: [{ role: "user", content: text }],
      });
      if (res.stop_reason === "refusal") return [200, { refused: true }];
      const raw = res.content.find((b) => b.type === "text")?.text;
      const p = JSON.parse(raw);
      const interests = ["R", "R", "I", "I", "A", "A", "S", "S", "E", "E", "C", "C"].map((k) => clamp01(p.interests[k]));
      const profile = { interests, stage: p.stage ?? "12" };
      for (const k of ["stream", "budget", "years", "govt", "location", "exams"]) if (p[k]) profile[k] = p[k];
      if (profile.stage !== "10" && !profile.stream) profile.stage = "10"; // unknown stream → show all streams
      return [200, { profile, summary: String(p.summary || "").slice(0, 300), model: res.model }];
    }

    // chat
    const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const pinned = (Array.isArray(body.careerIds) ? body.careerIds : []).filter((id) => CAREER_BY_ID[id]).slice(0, 4);
    const context = history.map((h) => h.text).join(" ") + " " + text;
    const ids = [...new Set([...pinned, ...retrieve(context, 4)])].slice(0, 6);
    const facts = ids.length ? ids.map(factSheet).join("\n\n") : "(No matching careers found in the dataset.)";
    const messages = [
      ...history.filter((h) => h && typeof h.text === "string" && ["user", "assistant"].includes(h.role))
        .map((h) => ({ role: h.role, content: h.text.slice(0, 1500) })),
      { role: "user", content: `<facts>\n${facts}\n</facts>\n\nStudent's question: ${text}` },
    ];
    if (messages[0]?.role !== "user") messages.shift();
    const res = await client.beta.messages.create({ ...base, system: CHAT_SYSTEM, messages });
    if (res.stop_reason === "refusal") return [200, { refused: true }];
    const answer = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return [200, { answer, careers: ids, model: res.model }];
  } catch (error) {
    if (Anthropic && error instanceof Anthropic.RateLimitError) return [429, { error: "busy" }];
    if (isAccountProblem(error, Anthropic)) {
      pausedUntil = Date.now() + PAUSE_MS;
      return [503, { error: "ai_paused", reason: error instanceof Anthropic.AuthenticationError ? "key" : "account" }];
    }
    if (Anthropic && error instanceof Anthropic.APIError) return [502, { error: "ai_error", status: error.status, type: error.error?.error?.type }];
    if (error instanceof SyntaxError) return [502, { error: "bad_ai_output" }];
    throw error;
  }
}

export default async function handler(req, res) {
  const key = (process.env.ANTHROPIC_API_KEY || "").trim(); // trim: a pasted key often carries a stray space or newline
  // GET /api/ask → a quick health check that says whether the key reached this deployment (never shows the key).
  const on = process.env.PATHWISE_USE_CLAUDE === "1";
  if (req.method === "GET") return res.status(200).json({ keyFound: Boolean(key), claudeOn: on, available: Boolean(key) && on && !aiPaused(), model: MODEL });
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!key || !on) return res.status(503).json({ error: "ai_not_configured" });
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: key });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
  const [status, payload] = await handle(body, { client, Anthropic, ip });
  res.status(status).json(payload);
}
