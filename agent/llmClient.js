import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadPolicyData,
  comparePartner,
  allianceOptions,
  cardSummary,
  computeAxisPortfolioCaps,
  simulateTransfer,
  optimizePortfolio,
  calculateNetYield,
  readReferenceDoc,
  getMemoryOverview,
} from './pointsOptimizer.js';
import { runMathScript } from './mathSandbox.js';
import { searchWeb, fetchUrlOrPdf } from './webSearch.js';
import {
  seatsAeroSearch,
  seatsAeroTrips,
  seatsAeroVerifyNonstop,
  matchRoundtripPairs,
  resolveSeatsAeroKey,
} from './seatsAero.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPT_PATH = path.join(__dirname, 'systemPrompt.md');
let cachedSystemPrompt = null;

function getSystemPromptTemplate() {
  if (!cachedSystemPrompt) {
    cachedSystemPrompt = fs.readFileSync(SYSTEM_PROMPT_PATH, 'utf8');
  }
  return cachedSystemPrompt;
}

const MAX_TOOL_ROUNDS = 10;
const STEP_TIMEOUT_MS = 90000;

/**
 * Typed Gemini Function Declarations exposing the entire neuro-symbolic tool belt:
 * deterministic policy calculators, sandboxed math script runner, 4-layer web search,
 * SSRF-safe URL/PDF reader, and 2-stage Seats.aero Pro API verifier.
 */
export const TOOL_DECLARATIONS = [
  {
    name: 'compare_partner',
    description:
      'Deterministically compare a specific airline or hotel loyalty program across ALL banks and credit cards (ratios, miles per 10K pts, portal-floor cost Rs/mile, caps, TAT, and HDFC Finnair Avios arbitrage). Supports effectiveDate="2027-01-01" to model Axis Magnus for Burgundy 2027 revised ratios/caps.',
    parameters: {
      type: 'OBJECT',
      properties: {
        partner: {
          type: 'STRING',
          description: 'Loyalty program name or alias (e.g., "aeroplan", "accor", "avios", "krisflyer", "jal", "flying blue", "miles & more", "qatar", "finnair", "marriott").',
        },
        includePromo: { type: 'BOOLEAN', description: 'Include active promotional overrides (e.g., Axis IndiGo BluChip intro offer).' },
        effectiveDate: {
          type: 'STRING',
          description: 'Optional ISO date YYYY-MM-DD (e.g., "2027-01-01" to apply Axis M4B scheduled 2027 revision ratios and caps; omit for current pre-2027 rules).',
        },
      },
      required: ['partner'],
    },
  },
  {
    name: 'alliance_options',
    description:
      'List all transferable loyalty partners and exact cross-bank ratios for an airline alliance or category: "Star Alliance", "Oneworld", "SkyTeam", "Avios", "Non-Alliance", or "Hotel".',
    parameters: {
      type: 'OBJECT',
      properties: {
        alliance: { type: 'STRING', description: 'Alliance or category name.' },
        includePromo: { type: 'BOOLEAN' },
        effectiveDate: { type: 'STRING', description: 'Optional YYYY-MM-DD (e.g., "2027-01-01").' },
      },
      required: ['alliance'],
    },
  },
  {
    name: 'card_summary',
    description:
      'Inspect a specific credit card complete policy profile: currency, earn rate, portal floor (Rs/pt), annual/monthly caps, redemption count cap, fees, expiry, scheduled 2027 revisions, and all supported partners grouped by ratio.',
    parameters: {
      type: 'OBJECT',
      properties: {
        bank: { type: 'STRING', description: 'Bank ID or name (e.g., "axis", "hsbc", "hdfc", or a learned bank).' },
        card: { type: 'STRING', description: 'Card name or alias (e.g., "magnus burgundy", "atlas", "infinia", "travelone", "regalia gold").' },
        includePromo: { type: 'BOOLEAN' },
        effectiveDate: { type: 'STRING', description: 'Optional YYYY-MM-DD (e.g., "2027-01-01").' },
      },
      required: ['bank', 'card'],
    },
  },
  {
    name: 'axis_portfolio_cap',
    description:
      'Compute combined Axis Bank annual transfer caps across multiple Axis cards (applies same-currency highest-card rule vs. cross-currency EDGE REWARD + EDGE MILES additive stacking, plus Apr 1, 2027 M4B no-clubbing rule).',
    parameters: {
      type: 'OBJECT',
      properties: {
        cards: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'List of Axis cards held (e.g., ["Magnus for Burgundy", "Atlas"]).',
        },
        effectiveDate: { type: 'STRING', description: 'Optional YYYY-MM-DD (e.g., "2027-01-01" or "2027-04-01").' },
      },
      required: ['cards'],
    },
  },
  {
    name: 'simulate_transfer',
    description:
      'Deterministically simulate a single bank card -> loyalty partner transfer. Checks exact ratio, minimums (incl. M&M 3,000-mile txn min), HDFC 100-pt multiples, annual/monthly/partner caps, Infinia 5-txn/month limit, TAT, Axis ID-linking cooldowns, and implied portal-floor opportunity cost in INR.',
    parameters: {
      type: 'OBJECT',
      properties: {
        bank: { type: 'STRING', description: 'Bank name/ID ("axis", "hsbc", "hdfc", or custom learned bank).' },
        card: { type: 'STRING', description: 'Card name/alias.' },
        partner: { type: 'STRING', description: 'Target loyalty partner name/alias.' },
        points: { type: 'NUMBER', description: 'Bank points to transfer (provide either points OR targetMiles).' },
        targetMiles: { type: 'NUMBER', description: 'Target partner miles desired (computes exact required bank points).' },
        usedGroupA: { type: 'NUMBER', description: 'Axis Group A points already transferred this calendar year.' },
        usedGroupB: { type: 'NUMBER', description: 'Axis Group B points already transferred this calendar year.' },
        usedMonth: { type: 'NUMBER', description: 'HDFC points already redeemed/transferred this calendar month.' },
        usedPartnerMiles: { type: 'NUMBER', description: 'Partner-specific miles already transferred this year (e.g., Miles & More 2L/yr cap).' },
        includePromo: { type: 'BOOLEAN' },
        effectiveDate: { type: 'STRING', description: 'Optional YYYY-MM-DD (e.g., "2027-01-01" for M4B 2027 ratios/caps).' },
      },
      required: ['bank', 'card', 'partner'],
    },
  },
  {
    name: 'optimize_portfolio',
    description:
      'Compute the mathematically optimal multi-bank, multi-card transfer split to generate targetMiles in a loyalty program. Automatically scores by portal-floor opportunity cost + expiry/Group-A/5-txn penalties, enforces Axis currency pooling & monthly caps, and automatically routes HDFC Avios via Finnair Plus for 2x/1.5x boost!',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetPartner: { type: 'STRING', description: 'Target loyalty partner (e.g., "Qatar Avios", "Aeroplan", "Accor", "KrisFlyer").' },
        targetMiles: { type: 'NUMBER', description: 'Target partner miles/points required.' },
        holdings: {
          type: 'ARRAY',
          description: 'List of user card holdings.',
          items: {
            type: 'OBJECT',
            properties: {
              bank: { type: 'STRING' },
              card: { type: 'STRING' },
              points: { type: 'NUMBER' },
              usedGroupA: { type: 'NUMBER' },
              usedGroupB: { type: 'NUMBER' },
              usedMonth: { type: 'NUMBER' },
              usedPartnerMiles: { type: 'NUMBER' },
            },
            required: ['bank', 'card', 'points'],
          },
        },
        maxTatDays: { type: 'NUMBER', description: 'Optional maximum acceptable working-day transfer TAT (e.g., 1 or 3 for urgent bookings).' },
        includePromo: { type: 'BOOLEAN' },
        effectiveDate: { type: 'STRING', description: 'Optional YYYY-MM-DD (e.g., "2027-01-01").' },
      },
      required: ['targetPartner', 'targetMiles', 'holdings'],
    },
  },
  {
    name: 'calculate_net_yield',
    description:
      'Compute exact Effective Value per Bank Point (Rs/pt) = (Cash Fare - Award Taxes - Transfer Fee) / Bank Points Used, and compare directly against the credit card portal cash floor (SmartBuy / Travel with Points) to determine whether transferring beats portal/cash booking.',
    parameters: {
      type: 'OBJECT',
      properties: {
        cashFareInr: { type: 'NUMBER', description: 'Comparable cash fare in INR.' },
        awardTaxesInr: { type: 'NUMBER', description: 'Award taxes + fuel surcharges (YQ/YR) in INR.' },
        transferFeeInr: { type: 'NUMBER', description: 'Bank transfer fee in INR (default 0).' },
        bankPointsUsed: { type: 'NUMBER', description: 'Total bank points transferred.' },
        partnerMiles: { type: 'NUMBER', description: 'Total partner miles redeemed (optional).' },
        cardPortalFloorInr: { type: 'NUMBER', description: 'Card portal floor in INR/pt (e.g., 1.00 for Infinia/DCB/HSBC Premier, 0.50 for Regalia Gold/TravelOne, 0.20 for Axis ER).' },
      },
      required: ['cashFareInr', 'bankPointsUsed'],
    },
  },
  {
    name: 'read_reference_doc',
    description:
      'Read the full curated Markdown reference document for deep edge-case T&Cs, quirks, and alliance route tables. Valid docName values: "axis", "hsbc", "hdfc", "alliances", "playbook".',
    parameters: {
      type: 'OBJECT',
      properties: {
        docName: { type: 'STRING', description: 'One of: "axis", "hsbc", "hdfc", "alliances", "playbook".' },
      },
      required: ['docName'],
    },
  },
  {
    name: 'run_math_script',
    description:
      'Execute a pure JavaScript calculation snippet inside a safe zero-I/O sandbox for custom multi-trip budgets, Dec-2026 vs. Jan-2027 split tables, 4-bucket INR net-yield matrices, or date-window math. Return a value with `return ...` or log via `console.log(...)`.',
    parameters: {
      type: 'OBJECT',
      properties: {
        code: { type: 'STRING', description: 'Pure JS function body returning computed JSON results (access `input` if inputData passed).' },
        inputData: { type: 'OBJECT', description: 'Optional JSON data object exposed as `input` inside the script.' },
      },
      required: ['code'],
    },
  },
  {
    name: 'search_web',
    description:
      'Search the live internet (Google Search grounding / Tavily / Serper) to verify current operating nonstop & 1-stop airlines, aircraft seat hardware (e.g., 787-9 lie-flat vs 787-8 recliner), airline award charts, fuel surcharges, cancellation/change fees, active bank transfer bonuses, promo awards, and live cash fares.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Specific, targeted search query.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'fetch_url_or_pdf',
    description:
      'Fetch and read a public webpage (HTML/tables) OR a PDF document (multimodal PDF extraction preserving tables, ratios, caps, and effective dates). Always use this whenever the user provides a URL or bank T&C PDF link!',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'Full https:// URL of the webpage or PDF to read.' },
        extractionPrompt: { type: 'STRING', description: 'Optional focused prompt when extracting a PDF.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'seats_aero_search',
    description:
      'Search cached award seat availability via the Seats.aero Pro Partner API (/partnerapi/search) across comma-separated origins, destinations, date windows, cabins, and loyalty programs. Always follow up critical dates with seats_aero_trips or seats_aero_verify_nonstop.',
    parameters: {
      type: 'OBJECT',
      properties: {
        origin: { type: 'STRING', description: 'Origin IATA code(s), comma-separated (e.g., "DEL,BOM,BLR").' },
        dest: { type: 'STRING', description: 'Destination IATA code(s), comma-separated (e.g., "HND,NRT" or "HAN,SGN").' },
        startDate: { type: 'STRING', description: 'Start date YYYY-MM-DD.' },
        endDate: { type: 'STRING', description: 'End date YYYY-MM-DD.' },
        cabin: { type: 'STRING', description: 'One of: "economy", "premium", "business", "first".' },
        sources: { type: 'STRING', description: 'Optional comma-separated programs: aeroplan,united,singapore,flyingblue,qatar,alaska,american,qantas,etihad,turkish,lifemiles.' },
        directOnly: { type: 'BOOLEAN', description: 'True to filter to direct flights only.' },
        limit: { type: 'NUMBER', description: 'Max rows to return (default 60).' },
      },
      required: ['origin', 'dest', 'startDate', 'endDate'],
    },
  },
  {
    name: 'seats_aero_trips',
    description:
      'Drill into flight-level trip details (/partnerapi/trips/{availabilityId}) to verify exact flight numbers, operating carriers, aircraft models (e.g., Boeing 787-9 vs 787-8), segment cabins, stops, remaining seats, and exact taxes/currency.',
    parameters: {
      type: 'OBJECT',
      properties: {
        availabilityId: { type: 'STRING', description: 'Availability ID returned by seats_aero_search.' },
        cabin: { type: 'STRING', description: 'Optional cabin filter: economy, premium, business, first.' },
        minCabinPct: { type: 'NUMBER', description: 'Minimum cabin percentage (default 100 for strictly full-cabin itineraries).' },
      },
      required: ['availabilityId'],
    },
  },
  {
    name: 'seats_aero_verify_nonstop',
    description:
      'MANDATORY for ANA (NH) and strictly-verified nonstop award audits! Runs 2-stage Seats.aero search -> concurrent /trips/{id}?min_cabin_pct=100 verification enforcing Stops=0, 100% cabin, strict operating carrier & flight number, optional aircraftFilter (e.g., "787-9"), RemainingSeats>=1, dual-program confirmation (Bold = BOTH programs), and 48h freshness (*). Returns both raw hits AND the standardized Outbound/Return monthly Markdown tables.',
    parameters: {
      type: 'OBJECT',
      properties: {
        origin: { type: 'STRING', description: 'Origin IATA(s), e.g., "DEL,BOM" or "DEL,BLR".' },
        dest: { type: 'STRING', description: 'Destination IATA(s), e.g., "HND,NRT".' },
        startDate: { type: 'STRING', description: 'Start date YYYY-MM-DD.' },
        endDate: { type: 'STRING', description: 'End date YYYY-MM-DD.' },
        cabin: { type: 'STRING', description: 'economy, premium, business (default), or first.' },
        carrier: { type: 'STRING', description: '2-letter IATA operating carrier code (e.g., "NH" for ANA, "JL" for JAL, "SQ" for Singapore Airlines, "VN" for Vietnam Airlines). Leave empty for any nonstop carrier.' },
        sources: { type: 'STRING', description: 'Comma-separated loyalty programs to cross-check (default "aeroplan,united" for ANA; e.g., "alaska,american,qantas" for JAL).' },
        direction: { type: 'STRING', description: '"both" (default), "outbound", or "return".' },
        aircraftFilter: { type: 'STRING', description: 'Optional regex filter on aircraft name (e.g., "787-9|A350|777" to enforce lie-flat Business seats).' },
        freshHours: { type: 'NUMBER', description: 'Fresh cache threshold in hours (default 48).' },
      },
      required: ['origin', 'dest', 'startDate', 'endDate'],
    },
  },
  {
    name: 'match_roundtrip_pairs',
    description:
      'Deterministically pair verified outbound and return flights within an exact trip duration window (e.g., 9-10 days), supporting both single-carrier and split-carrier round-trips (such as ANA outbound + JAL 787-9 return, or JAL 787-9 outbound + ANA return).',
    parameters: {
      type: 'OBJECT',
      properties: {
        outboundFlights: {
          type: 'ARRAY',
          description: 'Array of verified outbound flight objects from seats_aero_verify_nonstop.',
          items: { type: 'OBJECT' },
        },
        returnFlights: {
          type: 'ARRAY',
          description: 'Array of verified return flight objects from seats_aero_verify_nonstop.',
          items: { type: 'OBJECT' },
        },
        minDays: { type: 'NUMBER', description: 'Minimum days between outbound and return (e.g., 9).' },
        maxDays: { type: 'NUMBER', description: 'Maximum days between outbound and return (e.g., 10).' },
      },
      required: ['outboundFlights', 'returnFlights', 'minDays', 'maxDays'],
    },
  },
];

function summarizeToolCall(name, args = {}) {
  switch (name) {
    case 'compare_partner':
      return `Comparing ${args.partner || 'partner'} across all banks${args.effectiveDate ? ` (${args.effectiveDate})` : ''}`;
    case 'alliance_options':
      return `Mapping ${args.alliance || 'alliance'} transfer options`;
    case 'card_summary':
      return `Checking ${args.bank || ''} ${args.card || ''} policy`;
    case 'axis_portfolio_cap':
      return `Computing Axis portfolio caps (${(args.cards || []).join(', ')})`;
    case 'simulate_transfer':
      return `Simulating ${args.card || args.bank} -> ${args.partner}`;
    case 'optimize_portfolio':
      return `Optimizing multi-bank split for ${Number(args.targetMiles || 0).toLocaleString()} ${args.targetPartner || ''}`;
    case 'calculate_net_yield':
      return `Computing net ₹/bank-point yield vs portal floor`;
    case 'read_reference_doc':
      return `Reading ${args.docName} policy reference`;
    case 'run_math_script':
      return `Running deterministic math script`;
    case 'search_web':
      return `Web search: ${String(args.query || '').slice(0, 72)}`;
    case 'fetch_url_or_pdf':
      return `Reading URL/PDF: ${String(args.url || '').slice(0, 72)}`;
    case 'seats_aero_search':
      return `Seats.aero search: ${args.origin} -> ${args.dest} (${args.startDate || ''}..${args.endDate || ''})`;
    case 'seats_aero_trips':
      return `Seats.aero flight-level drill-down (${String(args.availabilityId || '').slice(0, 14)})`;
    case 'seats_aero_verify_nonstop':
      return `Verifying nonstop ${args.carrier || 'all'} ${args.cabin || 'business'} (${args.origin} <-> ${args.dest})`;
    case 'match_roundtrip_pairs':
      return `Matching ${args.minDays}-${args.maxDays} day round-trip pairs`;
    default:
      return name;
  }
}

async function executeTool(name, args, ctx) {
  const { policyData, geminiApiKey, seatsAeroApiKey, signal, collectedSources } = ctx;
  switch (name) {
    case 'compare_partner':
      return comparePartner(policyData, args.partner, {
        includePromo: Boolean(args.includePromo),
        effectiveDate: args.effectiveDate || null,
      });
    case 'alliance_options':
      return allianceOptions(policyData, args.alliance, {
        includePromo: Boolean(args.includePromo),
        effectiveDate: args.effectiveDate || null,
      });
    case 'card_summary':
      return cardSummary(policyData, args.bank, args.card, {
        includePromo: Boolean(args.includePromo),
        effectiveDate: args.effectiveDate || null,
      });
    case 'axis_portfolio_cap':
      return computeAxisPortfolioCaps(policyData, args.cards || [], {
        effectiveDate: args.effectiveDate || null,
      });
    case 'simulate_transfer':
      return simulateTransfer(policyData, args);
    case 'optimize_portfolio':
      return optimizePortfolio(policyData, args);
    case 'calculate_net_yield':
      return calculateNetYield(args);
    case 'read_reference_doc':
      return readReferenceDoc(args.docName);
    case 'run_math_script':
      return runMathScript(args.code, args.inputData || {});
    case 'search_web': {
      const res = await searchWeb(args.query, { geminiApiKey, signal });
      for (const r of res.results || []) {
        if (r.url) collectedSources.push({ title: r.title || r.url, url: r.url });
      }
      return res;
    }
    case 'fetch_url_or_pdf': {
      const res = await fetchUrlOrPdf(args.url, {
        geminiApiKey,
        extractionPrompt: args.extractionPrompt || '',
        signal,
      });
      if (res.ok && res.url) collectedSources.push({ title: res.title || res.url, url: res.url });
      return res;
    }
    case 'seats_aero_search':
      return await seatsAeroSearch({ ...args, apiKey: seatsAeroApiKey, signal });
    case 'seats_aero_trips':
      return await seatsAeroTrips({ ...args, apiKey: seatsAeroApiKey, signal });
    case 'seats_aero_verify_nonstop':
      return await seatsAeroVerifyNonstop({ ...args, apiKey: seatsAeroApiKey, signal });
    case 'match_roundtrip_pairs':
      return matchRoundtripPairs(args);
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function buildDynamicSystemInstruction({ policyData, learnedCards, userProfile, seatsAeroApiKey }) {
  const basePrompt = getSystemPromptTemplate();
  const todayIso = new Date().toISOString().slice(0, 10);
  const mem = getMemoryOverview(policyData, learnedCards);

  const bankBullets = mem.banks
    .map((b) => `- **${b.name}** (\`${b.id}\`): ${b.cardsCount} cards, ${b.partnersCount} partners, capping=${b.capCycle}`)
    .join('\n');

  const learnedBullets = learnedCards.length
    ? learnedCards
        .map((c) => {
          const cleanSummary = String(c.summary || '')
            .replace(/<!--\s*STRUCTURED_POLICY_JSON[\s\S]*?-->/g, '')
            .trim();
          return `- **${c.bankName} — ${c.cardName}**${c.sourceUrl ? ` (${c.sourceUrl})` : ''}:\n  ${cleanSummary.slice(0, 1200)}`;
        })
        .join('\n')
    : 'None';

  let profileSection = 'None saved yet.';
  if (userProfile && typeof userProfile === 'object') {
    const parts = [];
    if (userProfile.homeAirports) parts.push(`- **Home Airports**: ${userProfile.homeAirports}`);
    if (Array.isArray(userProfile.holdings) && userProfile.holdings.length) {
      parts.push(
        `- **Saved Credit Cards & Balances**:\n` +
          userProfile.holdings
            .map(
              (h) =>
                `  - ${h.bank} ${h.card}: ${Number(h.points || 0).toLocaleString('en-IN')} pts` +
                `${h.usedGroupA ? ` (Used Grp A: ${Number(h.usedGroupA).toLocaleString('en-IN')})` : ''}` +
                `${h.usedGroupB ? ` (Used Grp B: ${Number(h.usedGroupB).toLocaleString('en-IN')})` : ''}` +
                `${h.usedMonth ? ` (Used Month: ${Number(h.usedMonth).toLocaleString('en-IN')})` : ''}`
            )
            .join('\n')
      );
    }
    if (userProfile.existingLoyaltyBalances) {
      parts.push(`- **Existing Airline/Hotel Loyalty Balances**: ${userProfile.existingLoyaltyBalances}`);
    }
    if (userProfile.preferences) {
      parts.push(`- **Standing Travel Preferences**: ${userProfile.preferences}`);
    }
    if (parts.length) profileSection = parts.join('\n');
  }

  const seatsAeroStatus = resolveSeatsAeroKey(seatsAeroApiKey)
    ? 'CONFIGURED (Pro API ready — use `seats_aero_verify_nonstop`, `seats_aero_search`, `seats_aero_trips`, and `match_roundtrip_pairs` directly!)'
    : 'NOT CONFIGURED (If user asks for live award seat dates, use `search_web` for route/chart info and remind them to click "Seats.aero Key" in the top bar for live Pro availability.)';

  return `${basePrompt}

---

## Live Runtime Context
- **Current Date**: ${todayIso}
- **Seats.aero Pro API Status**: ${seatsAeroStatus}
- **Stored Policy Store**: ${mem.banks.length} banks, ${mem.partnersCount} unique loyalty partners (${mem.airlinesCount} airlines, ${mem.hotelsCount} hotels)
${bankBullets}

### User's Saved Portfolio Profile
${profileSection}

### User's Custom Learned Cards in Memory
${learnedBullets}`;
}

function shouldEnableThinking(model) {
  const m = String(model || '').toLowerCase();
  return (
    m.includes('neon') ||
    m.includes('carbon') ||
    m.includes('hydrogen') ||
    m.includes('pro') ||
    m.includes('2.5-flash') ||
    m.includes('3.8-flash')
  );
}

async function callGeminiOnce({
  apiKey,
  model,
  systemInstruction,
  contents,
  useTools = true,
  enableThinking = true,
  signal = null,
}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      maxOutputTokens: 16384,
      ...(enableThinking ? { thinkingConfig: { thinkingBudget: 8192 } } : {}),
    },
    ...(useTools ? { tools: [{ functionDeclarations: TOOL_DECLARATIONS }] } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new Error('Request cancelled by user');
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, status: resp.status, error: `${model} HTTP ${resp.status}: ${errText.slice(0, 260)}` };
    }
    const data = await resp.json();
    return { ok: true, status: 200, data };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      error: `${model} error: ${err instanceof Error ? err.message : String(err)}`,
      aborted: signal?.aborted || false,
    };
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Runs a full multi-hop function-calling ReAct agent loop against Gemini.
 * Handles extended thinking parts properly (never reading `parts[0]` blindly!),
 * preserves raw model content (including `thoughtSignature`) across tool turns,
 * supports parallel tool execution, chat PDF/image attachments, and SSE progress callbacks.
 */
export async function generateWithGemini({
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
  const key = (geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;

  const emit = (type, payload) => {
    if (typeof onEvent === 'function') {
      try {
        onEvent(type, payload);
      } catch {
        // ignore listener errors
      }
    }
  };

  const policyData = loadPolicyData(learnedCards);
  const systemInstruction = buildDynamicSystemInstruction({
    policyData,
    learnedCards,
    userProfile,
    seatsAeroApiKey,
  });

  // Build normalized conversation history
  const baseContents = [];
  for (const m of history.slice(-24)) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = (m.content || '').trim();
    if (!text) continue;
    if (baseContents.length === 0 && role !== 'user') continue;
    if (baseContents.length > 0 && baseContents[baseContents.length - 1].role === role) {
      baseContents[baseContents.length - 1].parts[0].text += `\n\n${text}`;
    } else {
      baseContents.push({ role, parts: [{ text }] });
    }
  }

  // Build current user turn parts (supports PDF, image, and text attachments directly!)
  const userParts = [];
  for (const att of Array.isArray(attachments) ? attachments.slice(0, 5) : []) {
    const fname = att.name || 'attachment';
    const mime = (att.mimeType || '').toLowerCase();
    const b64 = att.contentBase64 || '';
    const isPdf = mime.includes('pdf') || fname.toLowerCase().endsWith('.pdf');
    const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(fname);

    if (b64 && isPdf) {
      userParts.push({ inlineData: { mimeType: 'application/pdf', data: b64 } });
      userParts.push({ text: `[Attached PDF document: ${fname}]` });
    } else if (b64 && isImage) {
      const resolvedMime = mime.startsWith('image/')
        ? mime
        : fname.toLowerCase().endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';
      userParts.push({ inlineData: { mimeType: resolvedMime, data: b64 } });
      userParts.push({ text: `[Attached Image: ${fname}]` });
    } else if (b64) {
      const decoded = Buffer.from(b64, 'base64').toString('utf8').slice(0, 25000);
      userParts.push({ text: `[Attached File: ${fname}]\n\`\`\`\n${decoded}\n\`\`\`` });
    } else if (att.contentText) {
      userParts.push({ text: `[Attached File: ${fname}]\n\`\`\`\n${String(att.contentText).slice(0, 25000)}\n\`\`\`` });
    }
  }
  userParts.push({ text: prompt });

  if (baseContents.length > 0 && baseContents[baseContents.length - 1].role === 'user') {
    baseContents[baseContents.length - 1].parts.push(...userParts);
  } else {
    baseContents.push({ role: 'user', parts: userParts });
  }

  // Model priority chain: honor user-selected model first, then high-reasoning -> fast fallbacks
  const defaultModels = [
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
  ];
  const models = preferredModel
    ? [preferredModel, ...defaultModels.filter((m) => m !== preferredModel)]
    : defaultModels;

  let lastError = null;
  const collectedSources = [];

  for (const model of models) {
    if (signal?.aborted) {
      return { text: null, error: 'Cancelled by user', model: null, toolCalls: [], searchSources: [] };
    }

    const contents = structuredClone(baseContents);
    const toolCallsLog = [];
    let enableThinking = shouldEnableThinking(model);
    let modelFailedFatal = false;
    let finalText = '';

    emit('status', { message: `Reasoning with ${model}...`, model });

    for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
      const isLastRound = round === MAX_TOOL_ROUNDS;
      let resp = await callGeminiOnce({
        apiKey: key,
        model,
        systemInstruction,
        contents,
        useTools: !isLastRound,
        enableThinking,
        signal,
      });

      // If model rejects thinkingConfig with HTTP 400, gracefully retry without thinkingConfig
      if (!resp.ok && resp.status === 400 && enableThinking && /thinking/i.test(resp.error || '')) {
        enableThinking = false;
        resp = await callGeminiOnce({
          apiKey: key,
          model,
          systemInstruction,
          contents,
          useTools: !isLastRound,
          enableThinking: false,
          signal,
        });
      }

      if (!resp.ok) {
        lastError = resp.error;
        if (resp.aborted) {
          return { text: null, error: 'Cancelled by user', model, toolCalls: toolCallsLog, searchSources: collectedSources };
        }
        console.warn(`Gemini API error (${model}, round ${round}):`, lastError);
        // On retryable / model-unavailable status on round 1, try next model in fallback chain
        if (round === 1 && [400, 403, 404, 429, 500, 503].includes(resp.status)) {
          modelFailedFatal = true;
          break;
        }
        // If failure happened mid-loop after tool work, break cleanly
        modelFailedFatal = true;
        break;
      }

      const candidate = resp.data?.candidates?.[0];
      const modelContent = candidate?.content;
      const parts = modelContent?.parts || [];

      // Collect functionCall parts (may be multiple parallel tool calls!)
      const functionCalls = parts.filter((p) => p.functionCall);
      // Extract ONLY non-thought text parts (fixes the critical parts[0].text thinking bug!)
      const visibleText = parts
        .filter((p) => typeof p.text === 'string' && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim();

      if (functionCalls.length === 0) {
        finalText = visibleText;
        break;
      }

      // Preserve exact raw modelContent (including any thoughtSignature on thinking models!)
      contents.push(modelContent);

      // Execute all requested tool calls in parallel
      const toolResults = await Promise.all(
        functionCalls.map(async (fcPart) => {
          const fc = fcPart.functionCall;
          const tname = fc.name;
          const targs = fc.args || {};
          const summary = summarizeToolCall(tname, targs);
          const startedAt = Date.now();

          emit('tool_start', { name: tname, summary, round });
          let output;
          let ok = true;
          try {
            output = await executeTool(tname, targs, {
              policyData,
              geminiApiKey: key,
              seatsAeroApiKey,
              signal,
              collectedSources,
            });
            if (output && output.error && !output.results && !output.matches) {
              ok = false;
            }
          } catch (err) {
            ok = false;
            output = { error: err instanceof Error ? err.message : String(err) };
          }
          const durationMs = Date.now() - startedAt;
          toolCallsLog.push({ name: tname, summary, ok, durationMs, round });
          emit('tool_done', { name: tname, summary, ok, durationMs, round });

          return {
            functionResponse: {
              name: tname,
              response: { result: output },
            },
          };
        })
      );

      contents.push({ role: 'user', parts: toolResults });
      emit('status', { message: `Synthesizing verified findings (step ${round + 1})...`, model });
    }

    if (!modelFailedFatal && finalText) {
      // Deduplicate collected web sources
      const seenUrls = new Set();
      const uniqueSources = collectedSources.filter((s) => {
        if (!s.url || seenUrls.has(s.url)) return false;
        seenUrls.add(s.url);
        return true;
      });
      return {
        text: finalText,
        error: null,
        model,
        toolCalls: toolCallsLog,
        searchSources: uniqueSources,
      };
    }

    if (!modelFailedFatal && !finalText) {
      lastError = `Empty response from ${model}`;
    }
  }

  return {
    text: null,
    error: lastError || 'Gemini call failed',
    model: null,
    toolCalls: [],
    searchSources: collectedSources,
  };
}
