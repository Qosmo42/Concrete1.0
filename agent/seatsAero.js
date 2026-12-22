const BASE_URL = 'https://seats.aero/partnerapi';

const CABIN_PREFIX = {
  economy: 'Y',
  premium: 'W',
  business: 'J',
  first: 'F',
};

const CITY_TO_IATA = {
  delhi: 'DEL',
  'new delhi': 'DEL',
  mumbai: 'BOM',
  bombay: 'BOM',
  bangalore: 'BLR',
  bengaluru: 'BLR',
  chennai: 'MAA',
  hyderabad: 'HYD',
  kolkata: 'CCU',
  kochi: 'COK',
  cochin: 'COK',
  ahmedabad: 'AMD',
  london: 'LHR',
  tokyo: 'HND,NRT',
  haneda: 'HND',
  narita: 'NRT',
  osaka: 'KIX',
  singapore: 'SIN',
  dubai: 'DXB',
  doha: 'DOH',
  'abu dhabi': 'AUH',
  paris: 'CDG',
  frankfurt: 'FRA',
  munich: 'MUC',
  zurich: 'ZRH',
  amsterdam: 'AMS',
  helsinki: 'HEL',
  istanbul: 'IST',
  bangkok: 'BKK',
  'kuala lumpur': 'KUL',
  hanoi: 'HAN',
  'ho chi minh': 'SGN',
  saigon: 'SGN',
  'da nang': 'DAD',
  vietnam: 'HAN,SGN',
  podgorica: 'TGD',
  tivat: 'TIV',
  dubrovnik: 'DBV',
  montenegro: 'TGD,TIV,DBV',
  'new york': 'JFK,EWR',
  newark: 'EWR',
  'san francisco': 'SFO',
  'los angeles': 'LAX',
  chicago: 'ORD',
  toronto: 'YYZ',
  vancouver: 'YVR',
  sydney: 'SYD',
  melbourne: 'MEL',
  'hong kong': 'HKG',
  taipei: 'TPE',
  seoul: 'ICN',
  rome: 'FCO',
  milan: 'MXP',
  madrid: 'MAD',
  vienna: 'VIE',
  bali: 'DPS',
  maldives: 'MLE',
  male: 'MLE',
  phuket: 'HKT',
  india: 'DEL,BOM,BLR',
  japan: 'HND,NRT',
  uk: 'LHR',
  'united kingdom': 'LHR',
  england: 'LHR',
  usa: 'JFK,EWR,SFO,ORD',
  us: 'JFK,EWR,SFO,ORD',
  'united states': 'JFK,EWR,SFO,ORD',
  america: 'JFK,EWR,SFO,ORD',
  europe: 'FRA,CDG,AMS,LHR,ZRH',
  australia: 'SYD,MEL',
  thailand: 'BKK',
  uae: 'DXB,AUH',
  france: 'CDG',
  germany: 'FRA,MUC',
  canada: 'YYZ,YVR',
};

// Bounded 15-minute TTL response cache to conserve Seats.aero daily Pro quota
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const responseCache = new Map();

function getCached(cacheKey) {
  const entry = responseCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    responseCache.delete(cacheKey);
    return null;
  }
  return entry.value;
}

function setCached(cacheKey, value) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, { ts: Date.now(), value });
}

export function resolveSeatsAeroKey(apiKey = '') {
  return (apiKey || process.env.SEATS_AERO_API_KEY || process.env.SEATS_AERO_PRO_KEY || '').trim();
}

async function apiGet(apiPath, params, apiKey, signal = null) {
  const key = resolveSeatsAeroKey(apiKey);
  if (!key) {
    throw new Error(
      'Seats.aero Pro API key not configured. Ask the user to click "Seats.aero Key" in the top-right bar and paste their pro_... key (or set SEATS_AERO_API_KEY on the server).'
    );
  }

  const url = new URL(`${BASE_URL}${apiPath}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v) !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const cacheKey = `${url.toString()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new Error('Aborted');
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const resp = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Partner-Authorization': key,
        Accept: 'application/json',
        'User-Agent': 'MilesPilot-PointsOptimizer/2.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      const errBody = (await resp.text().catch(() => '')).slice(0, 400);
      throw new Error(`Seats.aero API HTTP ${resp.status}: ${errBody}`);
    }
    const rateLimitRemaining = resp.headers.get('X-RateLimit-Remaining') || null;
    const payload = await resp.json();
    const out = { payload, rateLimitRemaining, fromCache: false };
    setCached(cacheKey, out);
    return out;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function runPool(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await workerFn(items[i], i);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export function extractRouteFromPrompt(text) {
  const lower = (text || '').toLowerCase();
  const iataPair = (text || '').match(/\b([A-Z]{3})\s*(?:to|->|-|–|↔|<->)\s*([A-Z]{3})\b/);
  if (iataPair) {
    return { origin: iataPair[1], destination: iataPair[2] };
  }

  const fromTo = lower.match(
    /\bfrom\s+([a-z\s]{2,22}?)\s+to\s+([a-z\s]{2,22}?)(?:\s+(?:in|on|for|during|by|via|with|using|\?|$))/i
  );
  if (fromTo) {
    const oRaw = fromTo[1].trim();
    const dRaw = fromTo[2].trim();
    const origin = CITY_TO_IATA[oRaw] || (oRaw.length === 3 ? oRaw.toUpperCase() : null);
    const destination = CITY_TO_IATA[dRaw] || (dRaw.length === 3 ? dRaw.toUpperCase() : null);
    if (origin && destination) return { origin, destination };
  }

  const found = [];
  for (const [city, code] of Object.entries(CITY_TO_IATA)) {
    const rx = new RegExp(`\\b${city.replace(/\s+/g, '\\s+')}\\b`, 'i');
    const m = rx.exec(lower);
    if (m) found.push({ idx: m.index, code });
  }
  const ignore = new Set(['TAT', 'API', 'SSO', 'INR', 'USD', 'CAD', 'EUR', 'MCC', 'DCC', 'EMI', 'URL', 'PDF', 'ANA', 'JAL', 'M4B', 'DCB', 'TRV', 'GST']);
  for (const m of (text || '').matchAll(/\b([A-Z]{3})\b/g)) {
    if (!ignore.has(m[1])) found.push({ idx: m.index, code: m[1] });
  }
  found.sort((a, b) => a.idx - b.idx);
  const uniqueCodes = [...new Set(found.map((f) => f.code))];
  if (uniqueCodes.length >= 2) {
    return { origin: uniqueCodes[0], destination: uniqueCodes[1] };
  }
  return null;
}

/**
 * Tool 1: Cached Award Search (/partnerapi/search) across comma-separated origins/dests & date window.
 */
export async function seatsAeroSearch({
  origin,
  dest,
  startDate = '',
  endDate = '',
  cabin = 'business',
  sources = '',
  directOnly = false,
  take = 500,
  limit = 60,
  apiKey = '',
  signal = null,
}) {
  const params = {
    origin_airport: String(origin || '').toUpperCase().replace(/\s+/g, ''),
    destination_airport: String(dest || '').toUpperCase().replace(/\s+/g, ''),
    take: Math.min(Math.max(Number(take) || 500, 10), 1000),
  };
  if (startDate) params.start_date = startDate;
  if (endDate) params.end_date = endDate;
  if (sources) params.sources = String(sources).toLowerCase().replace(/\s+/g, '');
  if (cabin) params.cabin = String(cabin).toLowerCase();
  if (directOnly) params.only_direct_flights = 'true';

  const { payload, rateLimitRemaining, fromCache } = await apiGet('/search', params, apiKey, signal);
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const ck = CABIN_PREFIX[String(cabin || 'business').toLowerCase()] || 'J';

  const filtered = rows
    .filter((r) => Boolean(r[`${ck}Available`]))
    .map((r) => ({
      availabilityId: r.ID || '',
      date: r.Date || '',
      route: `${r.Route?.OriginAirport || '?'}->${r.Route?.DestinationAirport || '?'}`,
      origin: r.Route?.OriginAirport || '',
      destination: r.Route?.DestinationAirport || '',
      program: r.Source || r.Route?.Source || '?',
      cabin: String(cabin || 'business').toLowerCase(),
      miles: Number(String(r[`${ck}MileageCost`] || '0').replace(/,/g, '')) || r[`${ck}MileageCost`] || null,
      remainingSeats: r[`${ck}RemainingSeats`] ?? null,
      direct: Boolean(r[`${ck}Direct`]),
      airlines: r[`${ck}Airlines`] || '',
      updatedAt: r.UpdatedAt || '',
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.miles) || 9999999) - (Number(b.miles) || 9999999));

  return {
    query: params,
    totalReturned: rows.length,
    availableCount: filtered.length,
    rateLimitRemaining,
    fromCache,
    note: 'Summary /search results can include mixed-cabin or codeshare itineraries. Always verify critical dates with seats_aero_trips or seats_aero_verify_nonstop before recommending irreversible transfers.',
    results: filtered.slice(0, Number(limit) || 60),
  };
}

/**
 * Tool 2: Flight-Level Trip Details (/partnerapi/trips/{id}) — flight numbers, aircraft, taxes, segments.
 */
export async function seatsAeroTrips({
  availabilityId,
  cabin = '',
  minCabinPct = 100,
  includeFiltered = false,
  limit = 25,
  apiKey = '',
  signal = null,
}) {
  if (!availabilityId) {
    return { error: 'availabilityId is required.' };
  }
  const params = {
    include_filtered: includeFiltered ? 'true' : 'false',
    min_cabin_pct: Number(minCabinPct ?? 100),
  };
  const { payload, rateLimitRemaining, fromCache } = await apiGet(
    `/trips/${encodeURIComponent(availabilityId)}`,
    params,
    apiKey,
    signal
  );

  let trips = Array.isArray(payload?.data) ? payload.data : [];
  if (cabin) {
    const target = String(cabin).toLowerCase();
    trips = trips.filter((t) => String(t.Cabin || '').toLowerCase() === target);
  }

  const formatted = trips.slice(0, Number(limit) || 25).map((t) => {
    const rawTaxes = t.TotalTaxes;
    const taxesFormatted = typeof rawTaxes === 'number' ? Number((rawTaxes / 100).toFixed(2)) : rawTaxes;
    return {
      cabin: t.Cabin || '?',
      miles: t.MileageCost ?? null,
      taxes: taxesFormatted,
      taxesCurrency: t.TaxesCurrency || '',
      remainingSeats: t.RemainingSeats ?? null,
      stops: t.Stops ?? null,
      totalDurationMin: t.TotalDuration ?? null,
      carriers: t.Carriers || '',
      flightNumbers: t.FlightNumbers || '',
      departsAt: t.DepartsAt || '',
      arrivesAt: t.ArrivesAt || '',
      updatedAt: t.UpdatedAt || '',
      segments: (t.AvailabilitySegments || []).map((s) => ({
        flightNumber: s.FlightNumber || '',
        origin: s.OriginAirport || '',
        destination: s.DestinationAirport || '',
        cabin: s.Cabin || '',
        aircraft: s.AircraftName || '',
        departsAt: s.DepartsAt || '',
        arrivesAt: s.ArrivesAt || '',
      })),
    };
  });

  return {
    availabilityId,
    count: formatted.length,
    rateLimitRemaining,
    fromCache,
    trips: formatted,
  };
}

/**
 * Tool 3: Generalized 2-Stage Strictly Verified Nonstop Audit (full parity with `ana-verify`!).
 * Drills concurrently into `/partnerapi/trips/{id}?min_cabin_pct=100` to eliminate phantom,
 * mixed-cabin, and codeshare (`AI358`) false positives, cross-checks across multiple programs
 * (default: Aeroplan + United for ANA `NH`), tags <=48h cache freshness (`*`), and outputs
 * standardized monthly Markdown comparison tables!
 */
export async function seatsAeroVerifyNonstop({
  origin = 'DEL,BOM',
  dest = 'HND,NRT',
  startDate,
  endDate,
  cabin = 'business',
  carrier = 'NH',
  sources = 'aeroplan,united',
  direction = 'both',
  freshHours = 48,
  aircraftFilter = '',
  apiKey = '',
  signal = null,
}) {
  const targetCabin = String(cabin || 'business').toLowerCase();
  const targetCarrier = String(carrier || '').toUpperCase().trim();
  const srcList = String(sources || 'aeroplan,united')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const sourcesParam = srcList.join(',');
  const ck = CABIN_PREFIX[targetCabin] || 'J';
  const freshCutoffMs = Date.now() - Number(freshHours || 48) * 3600 * 1000;
  const aircraftRx = aircraftFilter ? new RegExp(aircraftFilter, 'i') : null;

  async function fetchCandidates(o, d) {
    const { payload, rateLimitRemaining } = await apiGet(
      '/search',
      {
        origin_airport: String(o).toUpperCase().replace(/\s+/g, ''),
        destination_airport: String(d).toUpperCase().replace(/\s+/g, ''),
        start_date: startDate,
        end_date: endDate,
        cabin: targetCabin,
        sources: sourcesParam,
        only_direct_flights: 'true',
        take: 500,
      },
      apiKey,
      signal
    );
    const rows = (Array.isArray(payload?.data) ? payload.data : []).filter((r) => {
      if (!r[`${ck}Available`]) return false;
      if (!targetCarrier) return true;
      return String(r[`${ck}Airlines`] || '').toUpperCase().includes(targetCarrier);
    });
    return { rows, rateLimitRemaining };
  }

  const tasks = [];
  let lastRemaining = null;

  if (direction === 'both' || direction === 'outbound') {
    const out = await fetchCandidates(origin, dest);
    lastRemaining = out.rateLimitRemaining ?? lastRemaining;
    out.rows.forEach((r) => tasks.push({ dir: 'OUT', row: r }));
  }
  if (direction === 'both' || direction === 'return') {
    const ret = await fetchCandidates(dest, origin);
    lastRemaining = ret.rateLimitRemaining ?? lastRemaining;
    ret.rows.forEach((r) => tasks.push({ dir: 'RET', row: r }));
  }

  // Cap concurrent /trips drill-downs at 120 to stay polite on Pro quota
  const cappedTasks = tasks.slice(0, 120);
  let errors = 0;
  const buckets = { OUT: [], RET: [] };

  await runPool(cappedTasks, 8, async ({ dir, row }) => {
    try {
      const { payload, rateLimitRemaining } = await apiGet(
        `/trips/${encodeURIComponent(row.ID)}`,
        { min_cabin_pct: 100 },
        apiKey,
        signal
      );
      if (rateLimitRemaining !== null) lastRemaining = rateLimitRemaining;

      for (const t of Array.isArray(payload?.data) ? payload.data : []) {
        if (String(t.Cabin || '').toLowerCase() !== targetCabin) continue;
        if (t.Stops !== 0) continue;

        const segs = Array.isArray(t.AvailabilitySegments) ? t.AvailabilitySegments : [];
        const fnStr = String(t.FlightNumbers || '');
        const carriersStr = String(t.Carriers || '').toUpperCase();

        const carrierMatch =
          !targetCarrier ||
          (carriersStr.includes(targetCarrier) &&
            (fnStr.toUpperCase().startsWith(targetCarrier) ||
              segs.some((s) => String(s.FlightNumber || '').toUpperCase().startsWith(targetCarrier))));

        const allTargetCabin =
          segs.length === 0 || segs.every((s) => String(s.Cabin || targetCabin).toLowerCase() === targetCabin);

        const aircraftStr = segs
          .map((s) => s.AircraftName || '')
          .filter(Boolean)
          .join(', ');
        if (aircraftRx && !aircraftRx.test(aircraftStr)) continue;

        const seats = t.RemainingSeats;
        if (carrierMatch && allTargetCabin && (seats === null || seats === undefined || Number(seats) >= 1)) {
          const rawTx = t.TotalTaxes ?? 0;
          const txStr = typeof rawTx === 'number' ? (rawTx / 100).toFixed(2) : String(rawTx);
          const updRaw = String(t.UpdatedAt || row.UpdatedAt || '');
          let isFresh = false;
          if (updRaw) {
            const parsedMs = Date.parse(updRaw);
            if (!Number.isNaN(parsedMs) && parsedMs >= freshCutoffMs) isFresh = true;
          }
          buckets[dir].push({
            date: row.Date,
            month: String(row.Date || '').slice(0, 7),
            day: Number(String(row.Date || '').slice(8, 10)),
            route: `${row.Route?.OriginAirport || '?'}->${row.Route?.DestinationAirport || '?'}`,
            program: String(row.Source || row.Route?.Source || '?').toLowerCase(),
            flight: fnStr,
            aircraft: aircraftStr,
            miles: t.MileageCost ?? null,
            taxes: `${txStr} ${t.TaxesCurrency || ''}`.trim(),
            seats: seats ?? null,
            updatedAt: updRaw.slice(0, 16),
            fresh: isFresh,
          });
        }
      }
    } catch {
      errors++;
    }
  });

  // Deduplicate cleanly
  for (const dir of ['OUT', 'RET']) {
    const seen = new Set();
    buckets[dir] = buckets[dir]
      .sort(
        (a, b) =>
          String(a.date).localeCompare(String(b.date)) ||
          String(a.route).localeCompare(String(b.route)) ||
          String(a.program).localeCompare(String(b.program)) ||
          String(a.flight).localeCompare(String(b.flight))
      )
      .filter((x) => {
        const sig = `${x.date}|${x.route}|${x.program}|${x.flight}`;
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
  }

  // Render standardized Markdown comparison table (exact parity with ana-verify!)
  function renderMarkdownSection(title, rows) {
    const lines = [`#### ${title}`];
    if (!rows.length) {
      lines.push(`No verified nonstop 100% ${targetCabin} ${targetCarrier || ''} seats found.`);
      return lines.join('\n');
    }

    const progA = srcList[0] || 'aeroplan';
    const progB = srcList[1] || null;
    const byMr = new Map();

    for (const x of rows) {
      const key = `${x.month}|${x.route}`;
      if (!byMr.has(key)) {
        byMr.set(key, {
          month: x.month,
          route: x.route,
          flight: x.flight,
          aircraft: x.aircraft,
          byProg: {},
        });
      }
      const entry = byMr.get(key);
      if (!entry.byProg[x.program]) entry.byProg[x.program] = {};
      entry.byProg[x.program][x.day] = x;
      if (x.flight) entry.flight = x.flight;
      if (x.aircraft) entry.aircraft = x.aircraft;
    }

    if (progB) {
      lines.push(`| Month | Route & Flight | ${progA} | ${progB} | Confirmed by BOTH |`);
      lines.push('| :--- | :--- | :--- | :--- | :--- |');
    } else {
      lines.push(`| Month | Route & Flight | ${progA} (Miles / Taxes) |`);
      lines.push('| :--- | :--- | :--- |');
    }

    const fmtDays = (mMap, boldSet) => {
      const days = Object.keys(mMap || {})
        .map(Number)
        .sort((a, b) => a - b);
      if (!days.length) return '(None)';
      return days
        .map((day) => {
          const item = mMap[day];
          const star = item.fresh ? '*' : '';
          const seatS = item.seats && Number(item.seats) > 1 ? ` (${item.seats})` : '';
          const tok = boldSet.has(day) ? `**${day}${star}**` : `${day}${star}`;
          return `${tok}${seatS}`;
        })
        .join(', ');
    };

    for (const info of [...byMr.values()].sort((a, b) => a.month.localeCompare(b.month) || a.route.localeCompare(b.route))) {
      const aMap = info.byProg[progA] || {};
      const bMap = progB ? info.byProg[progB] || {} : {};
      const bothDays = progB
        ? Object.keys(aMap)
            .map(Number)
            .filter((d) => bMap[d])
            .sort((a, b) => a - b)
        : [];
      const boldSet = new Set(bothDays);

      if (progB) {
        const bothStr = bothDays.length
          ? bothDays
              .map((day) => {
                const star = aMap[day].fresh || bMap[day].fresh ? '*' : '';
                const seats = Math.max(Number(aMap[day].seats || 1), Number(bMap[day].seats || 1));
                const seatS = seats > 1 ? ` (${seats} seats)` : '';
                return `**${day}${star}**${seatS}`;
              })
              .join(', ')
          : '(None)';
        lines.push(
          `| ${info.month} | \`${info.route}\` (${info.flight}${info.aircraft ? `, ${info.aircraft}` : ''}) | ${fmtDays(aMap, boldSet)} | ${fmtDays(bMap, boldSet)} | ${bothStr} |`
        );
      } else {
        const sample = Object.values(aMap)[0];
        const costNote = sample?.miles ? ` (${Number(sample.miles).toLocaleString()} mi + ${sample.taxes})` : '';
        lines.push(
          `| ${info.month} | \`${info.route}\` (${info.flight}${info.aircraft ? `, ${info.aircraft}` : ''}) | ${fmtDays(aMap, boldSet)}${costNote} |`
        );
      }
    }
    return lines.join('\n');
  }

  const mdSections = [];
  if (direction === 'both' || direction === 'outbound') {
    mdSections.push(renderMarkdownSection(`1. Outbound: ${String(origin).toUpperCase()} → ${String(dest).toUpperCase()}`, buckets.OUT));
  }
  if (direction === 'both' || direction === 'return') {
    mdSections.push(renderMarkdownSection(`2. Return: ${String(dest).toUpperCase()} → ${String(origin).toUpperCase()}`, buckets.RET));
  }

  const legend =
    srcList.length >= 2
      ? `Legend: **Bold** = Confirmed by BOTH ${srcList[0]} & ${srcList[1]} (highest live confidence) | Non-bold = Single program | \`*\` = Cache refreshed within last ${freshHours}h | X-RateLimit-Remaining: ${lastRemaining ?? 'n/a'}`
      : `Legend: \`*\` = Cache refreshed within last ${freshHours}h | X-RateLimit-Remaining: ${lastRemaining ?? 'n/a'}`;

  return {
    carrier: targetCarrier || 'ANY',
    cabin: targetCabin,
    window: `${startDate} to ${endDate}`,
    sources: srcList,
    candidatesChecked: cappedTasks.length,
    candidatesTruncated: Math.max(0, tasks.length - cappedTasks.length),
    errors,
    rateLimitRemaining: lastRemaining,
    legend,
    formattedMarkdown: `${mdSections.join('\n\n')}\n\n*${legend}*`,
    outbound: buckets.OUT,
    return: buckets.RET,
  };
}

/**
 * Tool 4: Match valid round-trip date pairs (e.g., 9-10 days interleaved) across verified
 * outbound & return flight lists (supports single-carrier OR split-carrier like ANA + JAL 787-9!).
 */
export function matchRoundtripPairs({ outboundFlights = [], returnFlights = [], minDays = 7, maxDays = 14, limit = 30 }) {
  const pairs = [];
  const minD = Number(minDays || 1);
  const maxD = Number(maxDays || 30);

  for (const out of outboundFlights) {
    const outMs = Date.parse(out.date);
    if (Number.isNaN(outMs)) continue;
    for (const ret of returnFlights) {
      const retMs = Date.parse(ret.date);
      if (Number.isNaN(retMs)) continue;
      const diffDays = Math.round((retMs - outMs) / (24 * 3600 * 1000));
      if (diffDays >= minD && diffDays <= maxD) {
        pairs.push({
          tripLengthDays: diffDays,
          outboundDate: out.date,
          outboundRoute: out.route,
          outboundFlight: out.flight,
          outboundAircraft: out.aircraft || '',
          outboundProgram: out.program,
          outboundMiles: out.miles,
          outboundTaxes: out.taxes,
          outboundFresh: Boolean(out.fresh),
          returnDate: ret.date,
          returnRoute: ret.route,
          returnFlight: ret.flight,
          returnAircraft: ret.aircraft || '',
          returnProgram: ret.program,
          returnMiles: ret.miles,
          returnTaxes: ret.taxes,
          returnFresh: Boolean(ret.fresh),
        });
      }
    }
  }

  pairs.sort(
    (a, b) =>
      Number(b.outboundFresh && b.returnFresh) - Number(a.outboundFresh && a.returnFresh) ||
      String(a.outboundDate).localeCompare(String(b.outboundDate)) ||
      a.tripLengthDays - b.tripLengthDays
  );

  return {
    totalMatchedPairs: pairs.length,
    windowDays: `${minD}-${maxD} days`,
    pairs: pairs.slice(0, Number(limit) || 30),
  };
}

/**
 * Backward-compatible thin wrapper used by fallback paths.
 */
export async function querySeatsAero({ origin, destination, apiKey, cabin = 'business' }) {
  const key = resolveSeatsAeroKey(apiKey);
  if (!key || !origin || !destination) {
    return { available: false, reason: !key ? 'no_key' : 'no_route', results: [] };
  }
  try {
    const res = await seatsAeroSearch({ origin, dest: destination, cabin, take: 100, limit: 25, apiKey: key });
    return {
      available: true,
      rateLimitRemaining: res.rateLimitRemaining,
      results: res.results,
    };
  } catch (err) {
    return { available: false, reason: err.message, results: [] };
  }
}
