import {
  loadPolicyData,
  comparePartner,
  simulateTransfer,
  optimizePortfolio,
  computeAxisPortfolioCaps,
  cardSummary,
} from './pointsOptimizer.js';
import { searchInternetForFlights } from './webSearch.js';
import { extractRouteFromPrompt, querySeatsAero } from './seatsAero.js';
import { generateWithGemini } from './llmClient.js';

const UI_QUESTIONS_RE = /<ui-questions>\s*([\s\S]*?)\s*<\/ui-questions>/gi;

export function parseStructuredQuestions(rawText) {
  const text = String(rawText || '');
  const questions = [];
  for (const m of text.matchAll(UI_QUESTIONS_RE)) {
    const block = m[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const parsed = JSON.parse(block);
      if (Array.isArray(parsed)) questions.push(...parsed);
      else if (parsed && typeof parsed === 'object') questions.push(parsed);
    } catch {
      // ignore malformed block
    }
  }
  return questions;
}

/**
 * Multi-card deterministic fallback (used ONLY when zero Gemini API key is configured
 * or all Gemini models fail). Uses the real pointsOptimizer.js engine across ALL
 * mentioned cards instead of single-card regex guesses.
 */
function buildDeterministicFallback({ prompt, historyText, learnedCards, seatsAeroData, route, searchResults }) {
  const data = loadPolicyData(learnedCards);
  const combined = `${historyText}\n${prompt}`;
  const lower = combined.toLowerCase();
  const sections = [];

  if (seatsAeroData?.available && seatsAeroData.results?.length > 0) {
    const saLines = [`### Live Seats.aero Award Availability (${route.origin} → ${route.destination})`];
    saLines.push('| Date | Program | Cabin | Miles | Seats | Direct | Airlines |');
    saLines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
    for (const r of seatsAeroData.results.slice(0, 12)) {
      saLines.push(
        `| ${r.date} | \`${r.program}\` | ${r.cabin} | ${r.miles ?? '–'} | ${r.remainingSeats ?? '?'} | ${r.direct ? 'Yes' : 'No'} | ${r.airlines || '–'} |`
      );
    }
    sections.push(saLines.join('\n'));
  }

  // Detect all cards mentioned (no longer if/else-if single-card bug!)
  const detectedCards = [];
  const cardChecks = [
    ['axis', 'burgundy_private', /\bburgundy\s*private|\bthe\s*one\s*metal/i],
    ['axis', 'magnus_burgundy', /\bmagnus\b.*\bburgundy|\bburgundy\b.*\bmagnus|\bm4b\b/i],
    ['axis', 'atlas', /\batlas\b/i],
    ['axis', 'olympus', /\bolympus\b/i],
    ['axis', 'reserve', /\baxis\s*reserve|\binfinite\s*reserve/i],
    ['hdfc', 'infinia', /\binfinia\b/i],
    ['hdfc', 'diners_club_black', /\bdiners\s*(club\s*)?black|\bdcb\b/i],
    ['hdfc', 'regalia_gold', /\bregalia\s*gold\b/i],
    ['hdfc', 'biz_power', /\bbiz\s*power\b/i],
    ['hsbc', 'prive', /\bhsbc\s*priv[eé]\b/i],
    ['hsbc', 'premier', /\bhsbc\s*premier\b/i],
    ['hsbc', 'travelone', /\btravel\s*one|\btravelone\b/i],
  ];
  for (const [bankId, cardId, rx] of cardChecks) {
    if (rx.test(lower)) detectedCards.push({ bankId, cardId });
  }

  // Detect mentioned loyalty partner
  const partnerHints = [
    'accor', 'aeroplan', 'avios', 'qatar', 'british airways', 'finnair', 'krisflyer',
    'flying blue', 'jal', 'air india', 'united', 'turkish', 'miles & more', 'marriott', 'lifemiles', 'lotusmiles',
  ];
  const matchedPartner = partnerHints.find((p) => lower.includes(p));

  if (matchedPartner) {
    const cmp = comparePartner(data, matchedPartner);
    if (cmp.matches?.length) {
      const m0 = cmp.matches[0];
      const lines = [`### ${m0.partnerName} — Verified Cross-Bank Ratios`];
      if (m0.arbitrageAlert) lines.push(`> **${m0.arbitrageAlert}**`);
      lines.push('| Bank | Card | Ratio | Per 10K Pts | Portal Floor Cost | Cap | TAT |');
      lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
      for (const r of m0.routes.slice(0, 12)) {
        lines.push(
          `| ${r.bank} | ${r.card} | \`${r.ratio}\` | ${r.yieldPer10kPts.toLocaleString('en-IN')} | ₹${r.floorCostPerMileInr}/mi | ${r.cap} | ${r.tat} |`
        );
      }
      sections.push(lines.join('\n'));
    }
  }

  if (detectedCards.length > 0) {
    for (const { bankId, cardId } of detectedCards) {
      const sum = cardSummary(data, bankId, cardId);
      const lines = [`### ${sum.cardName} (${sum.bankName})`];
      lines.push(`- **Currency:** \`${sum.currency}\` | **Portal Floor:** ₹${sum.portalFloorInr ?? 'N/A'}/pt | **Expiry:** ${sum.expiryYears}`);
      if (bankId === 'axis') {
        lines.push(
          `- **Current Caps (through Dec 31, 2026):** Overall **${sum.caps.annual_cap_total?.toLocaleString('en-IN')}** (Group A: ${sum.caps.annual_cap_group_a?.toLocaleString('en-IN')}, Group B: ${sum.caps.annual_cap_group_b?.toLocaleString('en-IN')})`
        );
        if (cardId === 'magnus_burgundy') {
          const sum2027 = cardSummary(data, 'axis', 'magnus_burgundy', { effectiveDate: '2027-01-01' });
          lines.push(
            `- **Scheduled Jan 1, 2027 Revision:** Overall **${sum2027.caps.annual_cap_total?.toLocaleString('en-IN')}** (Group A: ${sum2027.caps.annual_cap_group_a?.toLocaleString('en-IN')} at uniform \`5:2\`; Group B: ${sum2027.caps.annual_cap_group_b?.toLocaleString('en-IN')} at uniform \`5:3\`). Apr 1, 2027 ends point clubbing; Jul 1, 2027 sets ₹40,000+tax fee (waived at ₹75L TRV).`
          );
        }
      } else if (bankId === 'hdfc') {
        lines.push(
          `- **Monthly Cap:** ${sum.caps.monthly_transfer_cap ? `${sum.caps.monthly_transfer_cap.toLocaleString('en-IN')} pts/mo` : sum.monthlyCapScope}${sum.monthlyRedemptionCountCap ? ` (max ${sum.monthlyRedemptionCountCap} redemptions/month)` : ''}`
        );
      } else {
        lines.push(`- **Transfer Caps:** None published (no Group A/B split; no inter-card pooling).`);
      }
      sections.push(lines.join('\n'));
    }

    const axisOnly = detectedCards.filter((c) => c.bankId === 'axis').map((c) => c.cardId);
    if (axisOnly.length > 1) {
      const ac = computeAxisPortfolioCaps(data, axisOnly);
      sections.push(
        `### Multi-Card Axis Portfolio Cap\n- **Stacks across currencies?** ${ac.stacks_across_currencies ? 'Yes (EDGE REWARD + EDGE MILES stack)' : 'No (same currency — highest card cap governs)'}\n- **Combined Units:** ${ac.combined_units_total.toLocaleString('en-IN')}`
      );
    }
  }

  if (searchResults.length > 0) {
    const webLines = [`### Live Web Findings${route ? ` (${route.origin} → ${route.destination})` : ''}`];
    for (const r of searchResults.slice(0, 5)) {
      webLines.push(`- **[${r.title}](${r.url})**${r.snippet ? ` — ${r.snippet}` : ''}`);
    }
    sections.push(webLines.join('\n'));
  }

  if (sections.length === 0) {
    sections.push(
      'I can compute deterministic multi-bank transfer splits, verify Seats.aero nonstop award seats, read bank T&C PDFs, and compare transfers against SmartBuy / Travel with Points floors.\n\nShare your **origin/destination**, **cabin class**, **cards & balances**, or paste any **bank T&C link/PDF** to begin!'
    );
  }

  return sections.join('\n\n');
}

export async function runAgent({
  prompt,
  history = [],
  learnedCards = [],
  userProfile = null,
  attachments = [],
  seatsAeroApiKey = '',
  geminiApiKey = '',
  preferredModel = '',
  onEvent = null,
  signal = null,
}) {
  // Primary path: Full Multi-Hop Function-Calling Gemini ReAct Agent
  const llmResult = await generateWithGemini({
    prompt,
    history,
    learnedCards,
    userProfile,
    attachments,
    seatsAeroApiKey,
    geminiApiKey,
    preferredModel,
    onEvent,
    signal,
  });

  if (llmResult?.text) {
    const clarifyingQuestions = parseStructuredQuestions(llmResult.text);
    return {
      reply: llmResult.text,
      clarifyingQuestions,
      toolCalls: llmResult.toolCalls || [],
      searchSources: llmResult.searchSources || [],
      model: llmResult.model,
      usedLlm: true,
    };
  }

  // Fallback path (only if no Gemini key or all models unreachable)
  const historyText = history.map((m) => m.content).join('\n');
  const route = extractRouteFromPrompt(prompt) || extractRouteFromPrompt(historyText);

  let searchResults = [];
  let seatsAeroData = { available: false, results: [] };
  if (route) {
    const [webRes, saRes] = await Promise.all([
      searchInternetForFlights(`${route.origin} to ${route.destination} award flight miles airlines`),
      querySeatsAero({ origin: route.origin, destination: route.destination, apiKey: seatsAeroApiKey }),
    ]);
    searchResults = webRes;
    seatsAeroData = saRes;
  }

  let reply = buildDeterministicFallback({
    prompt,
    historyText,
    learnedCards,
    seatsAeroData,
    route,
    searchResults,
  });

  if (llmResult?.error) {
    reply = `> *Note: Gemini AI could not be reached (${llmResult.error}). Showing deterministic policy engine analysis below.*\n\n${reply}`;
  } else {
    reply = `> *Note: No Gemini API key is configured. Click **Gemini Key** in the top bar (or set \`GEMINI_API_KEY\` on the server) to enable full multi-step AI research, live Google Search, PDF reading, and custom strategy optimization.*\n\n${reply}`;
  }

  return {
    reply,
    clarifyingQuestions: [],
    toolCalls: [],
    searchSources: searchResults,
    model: null,
    usedLlm: false,
  };
}

// Re-export helpers for direct unit testing & API routes
export { loadPolicyData, comparePartner, simulateTransfer, optimizePortfolio };
