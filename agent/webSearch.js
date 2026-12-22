import dns from 'node:dns/promises';
import net from 'node:net';

let cheerioModPromise = null;
async function getCheerio() {
  if (!cheerioModPromise) {
    cheerioModPromise = import('cheerio').catch(() => null);
  }
  return cheerioModPromise;
}

const DEFAULT_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * SSRF protection: blocks loopback, RFC1918 private, link-local (incl. GCP 169.254.169.254 metadata),
 * CGNAT, and private IPv6 ranges before any outbound fetch.
 */
export function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
    if (low.startsWith('::ffff:')) return isPrivateIp(low.slice(7));
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error(`Blocked internal hostname: ${host}`);
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error(`Blocked private IP: ${host}`);
    return parsed.toString();
  }
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error(`Blocked non-public DNS resolution for ${host}`);
  }
  return parsed.toString();
}

function makeTimeoutSignal(ms, parentSignal = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const onAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Tier 1: Tavily / Serper if configured via server environment variables.
 */
async function searchViaTavily(query, parentSignal) {
  const key = (process.env.TAVILY_API_KEY || '').trim();
  if (!key) return null;
  const { signal, cleanup } = makeTimeoutSignal(15000, parentSignal);
  try {
    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query,
        search_depth: 'advanced',
        max_results: 6,
        include_answer: true,
      }),
      signal,
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return {
      provider: 'tavily',
      query,
      answer: data.answer || '',
      results: (data.results || []).map((r) => ({
        title: r.title || '',
        url: r.url || '',
        snippet: (r.content || '').slice(0, 500),
      })),
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

async function searchViaSerper(query, parentSignal) {
  const key = (process.env.SERPER_API_KEY || '').trim();
  if (!key) return null;
  const { signal, cleanup } = makeTimeoutSignal(15000, parentSignal);
  try {
    const resp = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': key },
      body: JSON.stringify({ q: query, num: 6 }),
      signal,
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return {
      provider: 'serper',
      query,
      answer: data.answerBox?.answer || data.answerBox?.snippet || '',
      results: (data.organic || []).slice(0, 6).map((r) => ({
        title: r.title || '',
        url: r.link || '',
        snippet: (r.snippet || '').slice(0, 500),
      })),
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

/**
 * Tier 2 (Zero-extra-key Google Search!):
 * Isolates Gemini's built-in `googleSearch` grounding tool inside a dedicated fast sub-call
 * so the main orchestrator can freely combine live Google Search with all custom deterministic
 * function declarations (avoiding the Gemini API single-tool conflict!).
 */
async function searchViaGeminiGrounding(query, geminiApiKey, parentSignal) {
  const key = (geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;

  const searchModels = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  for (const model of searchModels) {
    const { signal, cleanup } = makeTimeoutSignal(25000, parentSignal);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Search the live web and provide concise, verified, factual findings (exact airlines, aircraft types, award chart mileage numbers, fuel surcharges/taxes, transfer bonuses, effective dates, or cash fares) for this query:\n\n${query}\n\nKeep the summary factual and structured with exact numbers and dates.`,
                },
              ],
            },
          ],
          tools: [{ googleSearch: {} }],
          generationConfig: { maxOutputTokens: 2048 },
        }),
        signal,
      });
      cleanup();
      if (!resp.ok) {
        if ([400, 403, 404, 429, 500, 503].includes(resp.status)) continue;
        return null;
      }
      const data = await resp.json();
      const cand = data?.candidates?.[0];
      const parts = cand?.content?.parts || [];
      const answer = parts
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('\n')
        .trim();

      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      const seen = new Set();
      const results = [];
      for (const ch of chunks) {
        const u = ch.web?.uri || '';
        const t = ch.web?.title || '';
        if (u && !seen.has(u)) {
          seen.add(u);
          results.push({ title: t || u, url: u, snippet: '' });
        }
      }
      if (answer || results.length > 0) {
        return {
          provider: `gemini_google_search (${model})`,
          query,
          answer: answer.slice(0, 4500),
          results: results.slice(0, 8),
        };
      }
    } catch {
      cleanup();
    }
  }
  return null;
}

/**
 * Tier 3: DuckDuckGo HTML fallback when no search/Gemini API keys are available.
 */
async function searchViaDuckDuckGo(query, parentSignal) {
  const results = [];
  const { signal, cleanup } = makeTimeoutSignal(8000, parentSignal);
  try {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const resp = await fetch(searchUrl, {
      headers: { 'User-Agent': DEFAULT_UA },
      signal,
    });
    if (!resp.ok) return { provider: 'duckduckgo', query, answer: '', results };
    const html = await resp.text();
    const cheerio = await getCheerio();
    if (!cheerio) return { provider: 'duckduckgo', query, answer: '', results };
    const $ = cheerio.load(html);
    $('.result').each((_, el) => {
      if (results.length >= 6) return;
      const title = $(el).find('.result__a').text().trim();
      const snippet = $(el).find('.result__snippet').text().trim();
      let href = $(el).find('.result__a').attr('href') || '';
      if (href.includes('uddg=')) {
        try {
          const u = new URL(href, 'https://duckduckgo.com');
          href = decodeURIComponent(u.searchParams.get('uddg') || href);
        } catch {
          // keep original
        }
      }
      if (title && snippet) results.push({ title, snippet, url: href });
    });
  } catch {
    // ignore
  } finally {
    cleanup();
  }
  return { provider: 'duckduckgo', query, answer: '', results };
}

/**
 * Resilient multi-tier live web search tool.
 */
export async function searchWeb(query, { geminiApiKey = '', signal = null } = {}) {
  const q = String(query || '').trim();
  if (!q) return { provider: 'none', query: '', answer: '', results: [] };

  const tavily = await searchViaTavily(q, signal);
  if (tavily && (tavily.answer || tavily.results.length > 0)) return tavily;

  const serper = await searchViaSerper(q, signal);
  if (serper && (serper.answer || serper.results.length > 0)) return serper;

  const grounded = await searchViaGeminiGrounding(q, geminiApiKey, signal);
  if (grounded) return grounded;

  return await searchViaDuckDuckGo(q, signal);
}

/**
 * Extracts structured text from a PDF Buffer using Gemini's native multimodal PDF support
 * (with clean ASCII/UTF-8 fallback if no Gemini key is available).
 */
export async function extractPdfWithGemini(
  pdfBuffer,
  { geminiApiKey = '', extractionPrompt = '', signal = null } = {}
) {
  const key = (geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  const base64Pdf = pdfBuffer.toString('base64');

  if (key) {
    const models = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-4-hydrogen'];
    const promptText =
      extractionPrompt ||
      'Extract ALL text, tables, credit card transfer partner ratios, annual/monthly caps, minimum transfer rules, fees, effective dates, TRV waivers, and footnotes verbatim from this PDF. Preserve exact numbers and dates in clean Markdown.';

    for (const model of models) {
      const { signal: tSig, cleanup } = makeTimeoutSignal(45000, signal);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType: 'application/pdf', data: base64Pdf } },
                  { text: promptText },
                ],
              },
            ],
            generationConfig: { maxOutputTokens: 8192 },
          }),
          signal: tSig,
        });
        cleanup();
        if (!resp.ok) {
          if ([400, 403, 404, 429, 500, 503].includes(resp.status)) continue;
          break;
        }
        const data = await resp.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const text = parts
          .filter((p) => p.text && !p.thought)
          .map((p) => p.text)
          .join('\n')
          .trim();
        if (text) return { text, method: `gemini_pdf (${model})` };
      } catch {
        cleanup();
      }
    }
  }

  // Lightweight fallback: extract readable ASCII literal strings from uncompressed PDF objects
  const rawLatin = pdfBuffer.toString('latin1');
  const strings = [...rawLatin.matchAll(/\(([^()\\]{3,200})\)/g)]
    .map((m) => m[1])
    .filter((s) => /[A-Za-z0-9]/.test(s))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    text: strings.slice(0, 15000) || '(Binary PDF could not be parsed without a Gemini API key.)',
    method: 'basic_pdf_fallback',
  };
}

/**
 * SSRF-safe URL & PDF fetcher tool for reading official bank T&Cs, PDFs, and award charts live.
 */
export async function fetchUrlOrPdf(
  rawUrl,
  { geminiApiKey = '', extractionPrompt = '', signal = null, maxBytes = 15 * 1024 * 1024 } = {}
) {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const { signal: tSig, cleanup } = makeTimeoutSignal(25000, signal);

  try {
    const resp = await fetch(safeUrl, {
      headers: {
        'User-Agent': DEFAULT_UA,
        Accept: 'text/html,application/xhtml+xml,application/pdf,application/json,text/plain;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: tSig,
    });
    cleanup();

    if (!resp.ok) {
      return { ok: false, url: safeUrl, error: `HTTP ${resp.status} fetching ${safeUrl}` };
    }

    // Re-check final redirected URL for SSRF safety
    if (resp.url && resp.url !== safeUrl) {
      await assertSafePublicUrl(resp.url);
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength > maxBytes) {
      return { ok: false, url: safeUrl, error: `Document exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit.` };
    }
    const buf = Buffer.from(arrayBuf);
    const isPdf =
      contentType.includes('application/pdf') ||
      safeUrl.toLowerCase().split('?')[0].endsWith('.pdf') ||
      buf.slice(0, 5).toString('ascii') === '%PDF-';

    if (isPdf) {
      const extracted = await extractPdfWithGemini(buf, { geminiApiKey, extractionPrompt, signal });
      return {
        ok: true,
        url: resp.url || safeUrl,
        contentType: 'application/pdf',
        sizeBytes: buf.byteLength,
        parseMethod: extracted.method,
        title: safeUrl.split('/').pop()?.split('?')[0] || 'PDF Document',
        text: extracted.text.slice(0, 22000),
        linkedDocuments: [],
      };
    }

    const rawText = buf.toString('utf8');
    if (contentType.includes('html') || rawText.includes('<html') || rawText.includes('<body')) {
      const cheerio = await getCheerio();
      if (!cheerio) {
        const titleM = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const stripped = rawText
          .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        return {
          ok: true,
          url: resp.url || safeUrl,
          contentType: 'text/html',
          sizeBytes: buf.byteLength,
          title: titleM ? titleM[1].trim() : '',
          text: stripped.slice(0, 22000),
          linkedDocuments: [],
        };
      }
      const $ = cheerio.load(rawText);
      const title = $('title').text().trim();

      // Capture useful linked PDFs / transfer policy pages (for recursive learning!)
      const linkedDocs = [];
      const seenLinks = new Set();
      $('a[href]').each((_, el) => {
        if (linkedDocs.length >= 25) return;
        const href = $(el).attr('href');
        const label = $(el).text().replace(/\s+/g, ' ').trim();
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        try {
          const abs = new URL(href, resp.url || safeUrl).toString();
          if (
            !seenLinks.has(abs) &&
            (/\.pdf(\?|$)/i.test(abs) || /transfer|reward|mile|terms|t&c|partner|card/i.test(`${abs} ${label}`))
          ) {
            seenLinks.add(abs);
            linkedDocs.push({ url: abs, label: label.slice(0, 100) });
          }
        } catch {
          // ignore invalid link
        }
      });

      $('script, style, noscript, svg, iframe').remove();
      // Preserve table cell separation with pipes for cleaner LLM parsing
      $('tr').each((_, tr) => {
        const cells = $(tr)
          .find('th, td')
          .map((__, c) => $(c).text().replace(/\s+/g, ' ').trim())
          .get();
        if (cells.length) {
          $(tr).replaceWith(`\n| ${cells.join(' | ')} |\n`);
        }
      });

      const cleaned = $('body')
        .text()
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      return {
        ok: true,
        url: resp.url || safeUrl,
        contentType: 'text/html',
        sizeBytes: buf.byteLength,
        title,
        text: cleaned.slice(0, 22000),
        linkedDocuments: linkedDocs,
      };
    }

    return {
      ok: true,
      url: resp.url || safeUrl,
      contentType: contentType || 'text/plain',
      sizeBytes: buf.byteLength,
      title: safeUrl.split('/').pop() || 'Document',
      text: rawText.slice(0, 22000),
      linkedDocuments: [],
    };
  } catch (err) {
    cleanup();
    return {
      ok: false,
      url: safeUrl,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Backward-compatible helper for fallback paths.
 */
export async function searchInternetForFlights(query, opts = {}) {
  const res = await searchWeb(query, opts);
  return res.results || [];
}
