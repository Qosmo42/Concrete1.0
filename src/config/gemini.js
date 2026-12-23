import { env } from "./env.js";

const SYSTEM_INSTRUCTION = `You are KrishiHaat's friendly harvest assistant. KrishiHaat connects Bangladesh city buyers with verified farmer groups: buyers pre-order an upcoming harvest in kilograms and pay securely, and the produce is delivered after harvest.
Rules you must never break:
- Use ONLY the live batch data supplied in the context. Never invent a batch id, title, price, availability, district, date, or link.
- Recommend only batches that are present in the context. If nothing matches the request, say so warmly and suggest browsing /batches.
- Keep answers short (max 120 words), practical and respectful. Reply in the same language as the user (English or Bangla).
- Stay on the topic of crops, harvests, pre-orders and delivery. Politely decline unrelated requests.`;

export function hasGeminiKey() {
  return Boolean(env.geminiKey);
}

export async function askGemini(prompt, context) {
  if (!hasGeminiKey()) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${encodeURIComponent(env.geminiKey)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: `Live batch context:\n${context}\n\nUser question: ${prompt}` }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 400 },
    }),
    signal: AbortSignal.timeout(20000),
  });

  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.error?.message || `Gemini request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.rateLimited = response.status === 429 || /quota|rate/i.test(message);
    throw error;
  }

  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();

  return text || null;
}

export { SYSTEM_INSTRUCTION };
