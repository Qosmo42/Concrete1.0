import { fetchUrlOrPdf, extractPdfWithGemini } from './webSearch.js';

/**
 * Extracts structured policy JSON + rich Markdown summary from user-supplied URLs
 * (with optional recursive crawling of linked per-card/T&C PDFs), uploaded files
 * (PDF, images, TXT, MD, CSV, HTML, JSON), and pasted policy text.
 */
async function structureWithGemini({
  bankName,
  cardName,
  combinedText,
  imageParts = [],
  sourceUrls = [],
  geminiApiKey = '',
}) {
  const key = (geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;

  const instruction = `You are a credit card rewards policy compiler.
Analyze the provided bank/card transfer policy material and return ONLY valid JSON matching this exact schema (no markdown code fences outside the JSON):
{
  "bankName": "Official Bank Name",
  "cardName": "Official Card Name",
  "markdownSummary": "Detailed Markdown reference covering earn rate, portal floor, point expiry, transfer partner table (partner, alliance/type, ratio, TAT), annual/monthly/per-partner caps, minimums/multiples, fees, ID-linking rules, and quirks.",
  "structuredPolicy": {
    "bankId": "snake_case_bank_slug",
    "cardId": "snake_case_card_slug",
    "currency": "REWARD_CURRENCY_CODE",
    "baseEarn": "e.g. 5 RP / Rs 150",
    "portalFloorInr": 0.5,
    "expiryYears": 3,
    "capCycle": "calendar_year | calendar_month | none | unknown",
    "annualCapTotal": null,
    "monthlyTransferCap": null,
    "monthlyCapScope": null,
    "monthlyRedemptionCountCap": null,
    "redemptionFeeInr": 0,
    "defaultTat": "e.g. 1-3 working days",
    "partnerRatios": {
      "Singapore Airlines KrisFlyer": [2, 1],
      "ALL - Accor Live Limitless": [2, 1]
    },
    "partnerTypes": {
      "Singapore Airlines KrisFlyer": "airline",
      "ALL - Accor Live Limitless": "hotel"
    },
    "partnerTats": {
      "Singapore Airlines KrisFlyer": "1-3 working days"
    },
    "notes": "Key operational rules, minimums, exclusions, or caveats"
  }
}

IMPORTANT:
- Express every ratio in partnerRatios as [bank_points_spent, partner_miles_received] (positive integers, e.g., 2:1 -> [2, 1], 1:2 -> [1, 2], 5:4 -> [5, 4]).
- If expiry is "never expires", set expiryYears to null.
- Only include partners and numbers explicitly verified in the source material. Do not invent ratios.`;

  const userParts = [
    ...imageParts,
    {
      text: `${instruction}\n\nTarget Bank: ${bankName || 'Detect from source'}\nTarget Card: ${cardName || 'Detect from source'}\nSource URLs: ${sourceUrls.join(', ') || 'Uploaded / Pasted Document'}\n\n=== SOURCE MATERIAL ===\n${combinedText.slice(0, 40000)}`,
    },
  ];

  const models = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-4-neon'];
  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: userParts }],
          generationConfig: {
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        if ([400, 403, 404, 429, 500, 503].includes(resp.status)) continue;
        return null;
      }
      const data = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawJson = parts
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim();
      const cleaned = rawJson.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed && parsed.markdownSummary) {
        return { parsed, model };
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function extractCardDetails({
  url = '',
  urls = [],
  documentText = '',
  files = [],
  bankName = '',
  cardName = '',
  recursive = false,
  geminiApiKey = '',
}) {
  const allUrls = [
    ...(url ? [String(url).trim()] : []),
    ...(Array.isArray(urls)
      ? urls.map((u) => String(u).trim())
      : typeof urls === 'string'
        ? urls.split('\n').map((u) => u.trim())
        : []),
  ].filter(Boolean);

  const uniqueUrls = [...new Set(allUrls)].slice(0, 6);
  const textChunks = [];
  const imageParts = [];
  let fetchedTitle = '';

  if (documentText && String(documentText).trim()) {
    textChunks.push(`### User Pasted Policy / Notes\n${String(documentText).trim()}`);
  }

  // Process uploaded files (supports PDF, images, TXT, MD, CSV, HTML, JSON)
  for (const f of Array.isArray(files) ? files.slice(0, 6) : []) {
    const fname = f.name || 'uploaded_file';
    const mime = (f.mimeType || '').toLowerCase();
    const b64 = f.contentBase64 || '';
    const isPdf = mime.includes('pdf') || fname.toLowerCase().endsWith('.pdf');
    const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(fname);

    if (b64 && isPdf) {
      const buf = Buffer.from(b64, 'base64');
      if (buf.byteLength > 15 * 1024 * 1024) {
        throw new Error(`Uploaded PDF "${fname}" exceeds 15 MB limit.`);
      }
      const res = await extractPdfWithGemini(buf, { geminiApiKey });
      textChunks.push(`### Uploaded PDF: ${fname} (${res.method})\n${res.text}`);
    } else if (b64 && isImage) {
      const resolvedMime = mime.startsWith('image/')
        ? mime
        : fname.toLowerCase().endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';
      imageParts.push({ inlineData: { mimeType: resolvedMime, data: b64 } });
      textChunks.push(`### Uploaded Image: ${fname} (attached visually)`);
    } else if (b64) {
      const decoded = Buffer.from(b64, 'base64').toString('utf8');
      textChunks.push(`### Uploaded File: ${fname}\n${decoded.slice(0, 20000)}`);
    } else if (f.contentText) {
      textChunks.push(`### Uploaded File: ${fname}\n${String(f.contentText).slice(0, 20000)}`);
    }
  }

  // Fetch provided URLs (with optional bounded recursive crawl of linked T&C / PDF pages)
  const visited = new Set();
  const childQueue = [];

  for (const targetUrl of uniqueUrls) {
    if (visited.has(targetUrl)) continue;
    visited.add(targetUrl);
    const fetched = await fetchUrlOrPdf(targetUrl, { geminiApiKey });
    if (!fetched.ok) {
      if (uniqueUrls.length === 1 && textChunks.length === 0 && imageParts.length === 0) {
        throw new Error(fetched.error || `Failed to fetch ${targetUrl}`);
      }
      textChunks.push(`### Source URL (Fetch Warning): ${targetUrl}\n${fetched.error}`);
      continue;
    }
    if (!fetchedTitle && fetched.title) fetchedTitle = fetched.title;
    textChunks.push(`### Source URL: ${fetched.url} (${fetched.title || fetched.contentType})\n${fetched.text}`);

    if (recursive && Array.isArray(fetched.linkedDocuments)) {
      for (const link of fetched.linkedDocuments) {
        if (!visited.has(link.url) && childQueue.length < 4) {
          childQueue.push(link.url);
        }
      }
    }
  }

  // Crawl up to 4 high-value linked T&C / PDF pages when recursive=true
  for (const childUrl of childQueue) {
    if (visited.has(childUrl)) continue;
    visited.add(childUrl);
    const fetched = await fetchUrlOrPdf(childUrl, { geminiApiKey });
    if (fetched.ok && fetched.text) {
      textChunks.push(`### Linked Policy Page: ${fetched.url} (${fetched.title || fetched.contentType})\n${fetched.text.slice(0, 12000)}`);
    }
  }

  const combinedText = textChunks.join('\n\n').trim();
  if (!combinedText && imageParts.length === 0) {
    throw new Error('Provide at least one valid URL, uploaded file (PDF/image/text), or pasted policy text.');
  }

  // Try structured LLM extraction first (compiles both rich Markdown + executable structuredPolicy JSON!)
  const llmStructured = await structureWithGemini({
    bankName,
    cardName,
    combinedText,
    imageParts,
    sourceUrls: [...visited],
    geminiApiKey,
  });

  if (llmStructured?.parsed) {
    const p = llmStructured.parsed;
    const resolvedBank = (bankName || p.bankName || 'Custom Bank').trim();
    const resolvedCard = (cardName || p.cardName || fetchedTitle || 'Custom Card').trim().slice(0, 120);
    const sp = p.structuredPolicy || null;
    const spBlock = sp ? `\n\n<!-- STRUCTURED_POLICY_JSON\n${JSON.stringify(sp)}\n-->` : '';
    const maxMdLen = Math.max(2000, 19400 - spBlock.length);
    const fullSummary = `${String(p.markdownSummary || '').slice(0, maxMdLen)}${spBlock}`;

    return {
      bankName: resolvedBank,
      cardName: resolvedCard,
      sourceUrl: uniqueUrls[0] || '',
      summary: fullSummary.slice(0, 19800),
      structuredPolicy: sp,
      partnersExtracted: sp?.partnerRatios ? Object.keys(sp.partnerRatios).length : 0,
      extractionMethod: `gemini_structured (${llmStructured.model})`,
    };
  }

  // Fallback regex extraction when no Gemini API key is configured
  const ratioMap = {};
  for (const m of combinedText.matchAll(/([A-Za-z0-9 &()'-]{3,42}?)\s*(?::|-|to|→|\|)?\s*(\d+)\s*:\s*(\d+)/g)) {
    const partnerLabel = m[1].trim();
    const bp = Number(m[2]);
    const pm = Number(m[3]);
    if (bp > 0 && pm > 0 && Object.keys(ratioMap).length < 30) {
      ratioMap[partnerLabel] = [bp, pm];
    }
  }

  const capMatches = [...combinedText.matchAll(/(?:cap|limit|maximum|max)[^.\n]{0,140}[.\n]/gi)]
    .slice(0, 8)
    .map((m) => m[0].trim());

  const resolvedBank = (bankName || 'Custom Bank').trim();
  const resolvedCard = (cardName || fetchedTitle || 'Custom Card').trim().slice(0, 120);

  const summaryParts = [
    `## ${resolvedBank} — ${resolvedCard}`,
    uniqueUrls.length ? `**Sources:** ${uniqueUrls.join(', ')}` : '**Source:** User-provided document',
  ];
  if (Object.keys(ratioMap).length > 0) {
    summaryParts.push(
      `### Detected Partner Ratios\n` +
        Object.entries(ratioMap)
          .map(([k, [bp, pm]]) => `- **${k}**: \`${bp}:${pm}\``)
          .join('\n')
    );
  }
  if (capMatches.length > 0) {
    summaryParts.push(`### Detected Caps & Limits\n${capMatches.map((c) => `- ${c}`).join('\n')}`);
  }
  summaryParts.push(`### Extracted Policy Excerpt\n${combinedText.slice(0, 4500)}`);

  const fallbackPolicy = Object.keys(ratioMap).length
    ? { partnerRatios: ratioMap, defaultTat: 'Check bank portal' }
    : null;
  const spBlock = fallbackPolicy ? `\n\n<!-- STRUCTURED_POLICY_JSON\n${JSON.stringify(fallbackPolicy)}\n-->` : '';

  return {
    bankName: resolvedBank,
    cardName: resolvedCard,
    sourceUrl: uniqueUrls[0] || '',
    summary: `${summaryParts.join('\n\n').slice(0, 19400 - spBlock.length)}${spBlock}`.slice(0, 19800),
    structuredPolicy: fallbackPolicy,
    partnersExtracted: Object.keys(ratioMap).length,
    extractionMethod: 'regex_fallback',
  };
}
