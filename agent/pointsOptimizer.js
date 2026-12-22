import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_PATH = path.join(ROOT_DIR, 'data', 'bank_policies.json');
export const REFERENCES_DIR = path.join(ROOT_DIR, 'references');

let cachedBasePolicies = null;

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom';
}

export function loadBasePolicies() {
  if (!cachedBasePolicies) {
    cachedBasePolicies = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  }
  return structuredClone(cachedBasePolicies);
}

/**
 * Safely parse a structuredPolicy JSON from a Firestore learned_card document,
 * whether stored in `structuredPolicyJson`, `structuredPolicy`, or embedded in `summary`.
 */
export function extractStructuredPolicyFromLearnedCard(cardDoc) {
  if (!cardDoc) return null;
  if (cardDoc.structuredPolicy && typeof cardDoc.structuredPolicy === 'object') {
    return cardDoc.structuredPolicy;
  }
  if (typeof cardDoc.structuredPolicyJson === 'string' && cardDoc.structuredPolicyJson.trim()) {
    try {
      return JSON.parse(cardDoc.structuredPolicyJson);
    } catch {
      // fall through
    }
  }
  const summary = String(cardDoc.summary || '');
  const m = summary.match(/<!--\s*STRUCTURED_POLICY_JSON\s*([\s\S]*?)\s*-->/);
  if (m) {
    try {
      return JSON.parse(m[1].trim());
    } catch {
      // fall through
    }
  }
  return null;
}

/**
 * Loads bank_policies.json and dynamically merges any user-learned cards with
 * structured partner ratios/caps so they work seamlessly inside the deterministic optimizer.
 */
export function loadPolicyData(learnedCards = []) {
  const data = loadBasePolicies();
  if (!Array.isArray(learnedCards) || learnedCards.length === 0) {
    return data;
  }

  for (const lc of learnedCards) {
    const sp = extractStructuredPolicyFromLearnedCard(lc);
    if (!sp || !sp.partnerRatios || typeof sp.partnerRatios !== 'object') continue;

    const bankId = slugify(sp.bankId || lc.bankName || 'custom_bank');
    const cardId = slugify(sp.cardId || lc.cardName || 'custom_card');

    if (!data.banks[bankId]) {
      data.banks[bankId] = {
        name: lc.bankName || sp.bankName || bankId,
        source_url: lc.sourceUrl || '',
        cap_cycle: sp.capCycle || 'unknown',
        has_partner_groups: false,
        multi_card_cap_rule: sp.multiCardCapRule || 'per_card',
        general_rules: {
          default_tat: sp.defaultTat || 'Check bank portal',
          notes: sp.notes || '',
        },
        partner_tat_working_days: {},
        partner_special_rules: {},
        cards: {},
      };
    }

    const bank = data.banks[bankId];
    const partnerRatios = {};

    for (const [rawKey, rawVal] of Object.entries(sp.partnerRatios)) {
      let bp = 0;
      let pm = 0;
      if (Array.isArray(rawVal) && rawVal.length >= 2) {
        bp = Number(rawVal[0]);
        pm = Number(rawVal[1]);
      } else if (typeof rawVal === 'string') {
        const rm = rawVal.match(/(\d+)\s*:\s*(\d+)/);
        if (rm) {
          bp = Number(rm[1]);
          pm = Number(rm[2]);
        }
      }
      if (!(bp > 0 && pm > 0)) continue;

      const resolved = resolvePartner(data, rawKey);
      let pid = resolved[0];
      if (!pid) {
        pid = slugify(rawKey);
        if (!data.partners[pid]) {
          data.partners[pid] = {
            name: rawKey,
            type: sp.partnerTypes?.[rawKey] === 'hotel' ? 'hotel' : 'airline',
            alliance: 'Unknown',
            avios_ecosystem: /avios|british airways|qatar|finnair|iberia/i.test(rawKey),
            aliases: [rawKey.toLowerCase()],
            typical_value_inr: 'Verify live',
          };
        }
      }
      partnerRatios[pid] = [bp, pm];
      if (sp.partnerTats?.[rawKey]) {
        bank.partner_tat_working_days[pid] = sp.partnerTats[rawKey];
      }
    }

    if (Object.keys(partnerRatios).length === 0) continue;

    bank.cards[cardId] = {
      name: lc.cardName || sp.cardName || cardId,
      aliases: [
        String(lc.cardName || '').toLowerCase(),
        `${String(lc.bankName || '').toLowerCase()} ${String(lc.cardName || '').toLowerCase()}`.trim(),
        cardId,
      ].filter(Boolean),
      currency: sp.currency || `${bankId.toUpperCase()}_RP`,
      base_earn: sp.baseEarn || '',
      portal_floor_inr: typeof sp.portalFloorInr === 'number' ? sp.portalFloorInr : 0.5,
      expiry_years: sp.expiryYears !== undefined ? sp.expiryYears : null,
      annual_cap_total: typeof sp.annualCapTotal === 'number' ? sp.annualCapTotal : null,
      monthly_transfer_cap: typeof sp.monthlyTransferCap === 'number' ? sp.monthlyTransferCap : null,
      monthly_cap_scope: sp.monthlyCapScope || (sp.monthlyTransferCap ? 'Monthly transfer cap' : 'Check bank portal'),
      monthly_redemption_count_cap: typeof sp.monthlyRedemptionCountCap === 'number' ? sp.monthlyRedemptionCountCap : null,
      redemption_fee_inr: typeof sp.redemptionFeeInr === 'number' ? sp.redemptionFeeInr : 0,
      partner_ratios: partnerRatios,
      learned_source_url: lc.sourceUrl || '',
    };
  }

  return data;
}

export function isPost2027(effectiveDate) {
  if (!effectiveDate) return false;
  const s = String(effectiveDate).trim();
  return s >= '2027-01-01';
}

export function isPostApr2027(effectiveDate) {
  if (!effectiveDate) return false;
  const s = String(effectiveDate).trim();
  return s >= '2027-04-01';
}

export function resolvePartner(data, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const partners = data.partners || {};
  if (partners[q]) return [q];
  if (q === 'avios' || q === 'avios ecosystem') {
    return Object.entries(partners)
      .filter(([, p]) => p.avios_ecosystem)
      .map(([pid]) => pid);
  }
  const exact = [];
  const partial = [];
  for (const [pid, p] of Object.entries(partners)) {
    const aliases = [...(p.aliases || []).map((a) => a.toLowerCase()), (p.name || '').toLowerCase(), pid];
    if (aliases.includes(q)) {
      exact.push(pid);
    } else if (aliases.some((a) => a.includes(q) || q.includes(a))) {
      partial.push(pid);
    }
  }
  return exact.length ? exact : partial;
}

export function resolveBankId(data, bankQuery) {
  const q = String(bankQuery || '').trim().toLowerCase();
  if (!q) return null;
  if (data.banks[q]) return q;
  for (const [bid, bank] of Object.entries(data.banks)) {
    const bname = String(bank.name || '').toLowerCase();
    if (bname === q || bname.includes(q) || q.includes(bid)) return bid;
  }
  return null;
}

export function resolveCard(data, bankQuery, cardQuery) {
  const bankId = resolveBankId(data, bankQuery);
  if (!bankId) {
    throw new Error(`Unknown bank '${bankQuery}'. Available: ${Object.keys(data.banks).join(', ')}`);
  }
  const bank = data.banks[bankId];
  const cards = bank.cards || {};
  const q = String(cardQuery || '').trim().toLowerCase();
  if (cards[q]) return { bankId, cardId: q, card: cards[q] };

  for (const [cid, c] of Object.entries(cards)) {
    const aliases = [...(c.aliases || []).map((a) => a.toLowerCase()), (c.name || '').toLowerCase(), cid];
    if (aliases.includes(q)) return { bankId, cardId: cid, card: c };
  }
  for (const [cid, c] of Object.entries(cards)) {
    const aliases = [...(c.aliases || []).map((a) => a.toLowerCase()), (c.name || '').toLowerCase(), cid];
    if (aliases.some((a) => a.includes(q) || q.includes(a))) return { bankId, cardId: cid, card: c };
  }
  throw new Error(
    `Unknown card '${cardQuery}' for bank '${bankId}'. Available: ${Object.keys(cards).join(', ')}`
  );
}

export function getAxisPartnerProfile(axisBank, pid) {
  for (const [prof, plist] of Object.entries(axisBank.ratio_profiles || {})) {
    if (plist.includes(pid)) return prof;
  }
  return null;
}

export function getAxisPartnerGroup(axisBank, pid) {
  for (const [grp, plist] of Object.entries(axisBank.partner_groups || {})) {
    if (plist.includes(pid)) return grp;
  }
  return null;
}

/**
 * Returns effective caps for a card, accounting for Axis Magnus for Burgundy's
 * scheduled Jan 1, 2027 cap reduction (10L -> 7.5L; Group A 2L -> 1.5L; Group B 8L -> 6L).
 */
export function getEffectiveCardCaps(bankId, cardId, card, effectiveDate = null) {
  if (
    bankId === 'axis' &&
    cardId === 'magnus_burgundy' &&
    isPost2027(effectiveDate) &&
    card.scheduled_revisions?.effective_2027_01_01
  ) {
    const rev = card.scheduled_revisions.effective_2027_01_01;
    return {
      annual_cap_total: rev.annual_cap_total,
      annual_cap_group_a: rev.annual_cap_group_a,
      annual_cap_group_b: rev.annual_cap_group_b,
      monthly_transfer_cap: null,
      revisionApplied: '2027-01-01',
    };
  }
  return {
    annual_cap_total: card.annual_cap_total ?? null,
    annual_cap_group_a: card.annual_cap_group_a ?? null,
    annual_cap_group_b: card.annual_cap_group_b ?? null,
    monthly_transfer_cap: card.monthly_transfer_cap ?? null,
    revisionApplied: null,
  };
}

/**
 * Returns { bp, pm, isPromo, revisionApplied } or null if unsupported.
 */
export function getCardPartnerRatio(data, bankId, cardId, pid, { includePromo = false, effectiveDate = null } = {}) {
  const bank = data.banks[bankId];
  if (!bank) return null;
  const card = bank.cards?.[cardId];
  if (!card) return null;

  // Axis Magnus for Burgundy Jan 1, 2027 uniform group ratios (Group A: 5:2, Group B: 5:3)
  if (
    bankId === 'axis' &&
    cardId === 'magnus_burgundy' &&
    isPost2027(effectiveDate) &&
    card.scheduled_revisions?.effective_2027_01_01?.group_ratios
  ) {
    const grp = getAxisPartnerGroup(bank, pid);
    if (!grp) return null;
    const r = card.scheduled_revisions.effective_2027_01_01.group_ratios[grp];
    if (!r) return null;
    return { bp: r[0], pm: r[1], isPromo: false, revisionApplied: '2027-01-01' };
  }

  if (includePromo && card.promo_overrides?.[pid]) {
    const r = card.promo_overrides[pid];
    return { bp: r[0], pm: r[1], isPromo: true, revisionApplied: null };
  }
  if (card.partner_ratios?.[pid]) {
    const r = card.partner_ratios[pid];
    return { bp: r[0], pm: r[1], isPromo: false, revisionApplied: null };
  }
  if (bank.ratio_profiles && card.profile_ratios) {
    const prof = getAxisPartnerProfile(bank, pid);
    if (!prof) return null;
    const r = card.profile_ratios[prof];
    if (!r) return null;
    return { bp: r[0], pm: r[1], isPromo: false, revisionApplied: null };
  }
  if (bank.tier_ratios && card.tier) {
    const r = bank.tier_ratios[card.tier]?.[pid];
    if (!r) return null;
    return { bp: r[0], pm: r[1], isPromo: false, revisionApplied: null };
  }
  return null;
}

export function getTatInfo(data, bankId, pid) {
  const bank = data.banks[bankId] || {};
  const tatMap = bank.partner_tat_working_days || {};
  const gr = bank.general_rules || {};
  const label = tatMap[pid] || gr.tat_smartbuy || gr.default_tat || 'Check bank portal';
  let maxDays = 15;
  for (const token of ['15', '14', '10', '7', '5', '4', '3', '2', '1']) {
    if (String(label).includes(token)) {
      maxDays = Number(token);
      break;
    }
  }
  return { label, maxDays };
}

export function computeAxisPortfolioCaps(data, cardQueries, { effectiveDate = null } = {}) {
  const byCurrency = {};
  const heldIds = [];
  for (const q of cardQueries) {
    const { cardId, card } = resolveCard(data, 'axis', q);
    heldIds.push(cardId);
    const caps = getEffectiveCardCaps('axis', cardId, card, effectiveDate);
    if (!byCurrency[card.currency]) byCurrency[card.currency] = [];
    byCurrency[card.currency].push({ cardId, card, caps });
  }

  const currencies = {};
  for (const [curr, items] of Object.entries(byCurrency)) {
    const best = items.reduce((acc, cur) =>
      cur.caps.annual_cap_total > acc.caps.annual_cap_total ? cur : acc
    );
    currencies[curr] = {
      cards_held: items.map((x) => x.card.name),
      governing_card_id: best.cardId,
      governing_card_name: best.card.name,
      annual_cap_total: best.caps.annual_cap_total,
      annual_cap_group_a: best.caps.annual_cap_group_a,
      annual_cap_group_b: best.caps.annual_cap_group_b,
      revision_applied: best.caps.revisionApplied,
    };
  }

  const warnings = [];
  if (
    heldIds.includes('magnus_burgundy') &&
    (byCurrency.EDGE_REWARD?.length || 0) > 1 &&
    isPostApr2027(effectiveDate)
  ) {
    warnings.push(
      'EFFECTIVE APR 1, 2027: Magnus for Burgundy EDGE REWARD Points CANNOT be clubbed/pooled with points from any other Axis cards/products. Each card transfers strictly at its own ratio.'
    );
  }

  return {
    effective_date: effectiveDate || 'current (pre-2027)',
    currencies,
    stacks_across_currencies: Object.keys(currencies).length > 1,
    combined_units_total: Object.values(currencies).reduce((s, v) => s + v.annual_cap_total, 0),
    warnings,
  };
}

export function validatePolicies(data) {
  const errors = [];
  const partners = data.partners || {};

  const axis = data.banks.axis;
  const ga = axis.partner_groups.A;
  const gb = axis.partner_groups.B;
  const axisAll = new Set([...ga, ...gb]);
  if (ga.length !== 18 || gb.length !== 9 || axisAll.size !== 27) {
    errors.push(`Axis group counts mismatch: A=${ga.length}, B=${gb.length}, union=${axisAll.size}`);
  }
  const profUnion = new Set();
  for (const lst of Object.values(axis.ratio_profiles)) {
    lst.forEach((p) => profUnion.add(p));
  }
  if (profUnion.size !== axisAll.size || [...axisAll].some((p) => !profUnion.has(p))) {
    errors.push('Axis ratio profiles mismatch partner groups');
  }
  const tatKeys = new Set(Object.keys(axis.partner_tat_working_days));
  if (tatKeys.size !== axisAll.size || [...axisAll].some((p) => !tatKeys.has(p))) {
    errors.push('Axis TAT map mismatch partner groups');
  }
  for (const [cid, c] of Object.entries(axis.cards)) {
    if (c.annual_cap_group_a + c.annual_cap_group_b !== c.annual_cap_total) {
      errors.push(`Axis card ${cid}: Group A + B != Total`);
    }
    if (Number((c.annual_cap_group_a / c.annual_cap_total).toFixed(4)) !== 0.2) {
      errors.push(`Axis card ${cid}: Group A is not 20%`);
    }
  }

  const hsbc = data.banks.hsbc;
  const t1 = new Set(Object.keys(hsbc.tier_ratios.tier1_premium));
  const t2 = new Set(Object.keys(hsbc.tier_ratios.tier2_platinum));
  if (t1.size !== 20 || t2.size !== 20 || [...t1].some((p) => !t2.has(p))) {
    errors.push(`HSBC partner mismatch: t1=${t1.size}, t2=${t2.size}`);
  }
  const hsbcAir = [...t1].filter((pid) => partners[pid]?.type === 'airline').length;
  const hsbcHot = [...t1].filter((pid) => partners[pid]?.type === 'hotel').length;
  if (hsbcAir !== 15 || hsbcHot !== 5) {
    errors.push(`HSBC air/hotel mismatch: air=${hsbcAir}, hotel=${hsbcHot}`);
  }

  const hdfc = data.banks.hdfc;
  const h1 = new Set(Object.keys(hdfc.tier_ratios.tier1_infinia_dcb));
  const h2 = new Set(Object.keys(hdfc.tier_ratios.tier2_regalia_gold_biz_power));
  if (h1.size !== 22 || h2.size !== 22 || [...h1].some((p) => !h2.has(p))) {
    errors.push(`HDFC partner mismatch: h1=${h1.size}, h2=${h2.size}`);
  }
  const hdfcAir = [...h1].filter((pid) => partners[pid]?.type === 'airline').length;
  const hdfcHot = [...h1].filter((pid) => partners[pid]?.type === 'hotel').length;
  if (hdfcAir !== 16 || hdfcHot !== 6) {
    errors.push(`HDFC air/hotel mismatch: air=${hdfcAir}, hotel=${hdfcHot}`);
  }

  for (const [bankId, bank] of Object.entries(data.banks)) {
    for (const [cid, card] of Object.entries(bank.cards || {})) {
      for (const pid of Object.keys(card.partner_ratios || {})) {
        if (!partners[pid]) {
          errors.push(`${bankId}/${cid}: unknown partner '${pid}' missing from master catalog`);
        }
      }
      for (const pid of Object.keys(partners)) {
        const r = getCardPartnerRatio(data, bankId, cid, pid);
        if (r && (r.bp <= 0 || r.pm <= 0)) {
          errors.push(`${bankId}/${cid}/${pid}: invalid ratio ${r.bp}:${r.pm}`);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      masterCatalogPartners: Object.keys(partners).length,
      airlines: Object.values(partners).filter((p) => p.type === 'airline').length,
      hotels: Object.values(partners).filter((p) => p.type === 'hotel').length,
      banks: Object.entries(data.banks).map(([id, b]) => ({
        id,
        name: b.name,
        cardsCount: Object.keys(b.cards || {}).length,
      })),
    },
  };
}

export function comparePartner(data, query, { includePromo = false, effectiveDate = null } = {}) {
  const pids = resolvePartner(data, query);
  if (!pids.length) {
    return { error: `No partner matched '${query}'.`, matches: [] };
  }

  const matches = [];
  for (const pid of pids) {
    const p = data.partners[pid];
    const routes = [];
    for (const [bankId, bank] of Object.entries(data.banks)) {
      for (const [cid, card] of Object.entries(bank.cards || {})) {
        const res = getCardPartnerRatio(data, bankId, cid, pid, { includePromo, effectiveDate });
        if (!res) continue;
        const { bp, pm, isPromo, revisionApplied } = res;
        const effectiveYieldPer10k = Math.floor((10000 / bp) * pm);
        const floor = card.portal_floor_inr || 0;
        const floorCostPerMile = Number(((floor * bp) / pm).toFixed(2));
        const grp = bankId === 'axis' ? getAxisPartnerGroup(bank, pid) : '-';
        const { label: tat, maxDays: tatDays } = getTatInfo(data, bankId, pid);
        const caps = getEffectiveCardCaps(bankId, cid, card, effectiveDate);

        let capStr = 'Uncapped';
        if (bankId === 'axis') {
          const capVal = grp === 'A' ? caps.annual_cap_group_a : caps.annual_cap_group_b;
          capStr = `Grp ${grp}: ${capVal.toLocaleString('en-IN')}/yr`;
          if (pid === 'lufthansa_miles_and_more') capStr += ' & 2,00,000 M&M/yr';
        } else if (bankId === 'hdfc') {
          capStr = caps.monthly_transfer_cap
            ? `${caps.monthly_transfer_cap.toLocaleString('en-IN')}/mo`
            : 'Check SmartBuy';
          if (card.monthly_redemption_count_cap) {
            capStr += ` (${card.monthly_redemption_count_cap} txns/mo)`;
          }
        } else if (caps.annual_cap_total) {
          capStr = `${caps.annual_cap_total.toLocaleString('en-IN')}/yr`;
        } else if (caps.monthly_transfer_cap) {
          capStr = `${caps.monthly_transfer_cap.toLocaleString('en-IN')}/mo`;
        }

        routes.push({
          bankId,
          bank: bank.name,
          cardId: cid,
          card: card.name,
          currency: card.currency,
          ratio: `${bp}:${pm}${isPromo ? ' (PROMO)' : ''}${revisionApplied ? ` (${revisionApplied})` : ''}`,
          bp,
          pm,
          yieldPer10kPts: effectiveYieldPer10k,
          portalFloorInr: floor,
          floorCostPerMileInr: floorCostPerMile,
          group: grp,
          cap: capStr,
          tat,
          tatDays,
        });
      }
    }

    routes.sort((a, b) => a.floorCostPerMileInr - b.floorCostPerMileInr || b.yieldPer10kPts - a.yieldPer10kPts);

    const arbitrageRoutes = [];
    if (pid === 'british_airways_club' || pid === 'qatar_privilege_club') {
      for (const cid of ['infinia', 'diners_club_black', 'regalia_gold', 'biz_power']) {
        const card = data.banks.hdfc?.cards?.[cid];
        if (!card) continue;
        const r = getCardPartnerRatio(data, 'hdfc', cid, 'finnair_plus');
        if (!r) continue;
        arbitrageRoutes.push({
          card: card.name,
          via: 'Finnair Plus -> 1:1 free Avios transfer',
          ratio: `${r.bp}:${r.pm}`,
          yieldPer10kPts: Math.floor((10000 / r.bp) * r.pm),
          floorCostPerMileInr: Number(((card.portal_floor_inr * r.bp) / r.pm).toFixed(2)),
        });
      }
    }

    matches.push({
      partnerId: pid,
      partnerName: p.name,
      type: p.type,
      alliance: p.alliance,
      aviosEcosystem: Boolean(p.avios_ecosystem),
      typicalValueInr: p.typical_value_inr,
      effectiveDate: effectiveDate || 'current (pre-2027)',
      arbitrageAlert:
        arbitrageRoutes.length > 0
          ? 'HDFC ARBITRAGE: Route via Finnair Plus (1:1 on Infinia/DCB vs 2:1 direct; 2:1 on Regalia Gold/Biz Power vs 3:1 direct) then transfer Avios 1:1 free!'
          : null,
      hdfcAviosArbitrageRoutes: arbitrageRoutes,
      routes,
    });
  }

  return { query, matches };
}

export function allianceOptions(data, allianceQuery, { includePromo = false, effectiveDate = null } = {}) {
  const q = String(allianceQuery || '').trim().toLowerCase();
  const matched = [];
  for (const [pid, p] of Object.entries(data.partners).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    const al = String(p.alliance || '').toLowerCase();
    if (q === 'avios' && p.avios_ecosystem) matched.push([pid, p]);
    else if ((q === 'hotel' || q === 'hotels') && p.type === 'hotel') matched.push([pid, p]);
    else if (al.includes(q)) matched.push([pid, p]);
  }
  if (!matched.length) {
    return {
      error: `No partners matched '${allianceQuery}'. Try: Star Alliance, Oneworld, SkyTeam, Avios, Non-Alliance, Hotel.`,
      programs: [],
    };
  }

  const programs = matched.map(([pid, p]) => {
    const axisGrp = getAxisPartnerGroup(data.banks.axis, pid);
    let axisSummary = null;
    if (axisGrp) {
      const rBp = getCardPartnerRatio(data, 'axis', 'burgundy_private', pid, { includePromo, effectiveDate });
      const rM4b = getCardPartnerRatio(data, 'axis', 'magnus_burgundy', pid, { includePromo, effectiveDate });
      const rAtl = getCardPartnerRatio(data, 'axis', 'atlas', pid, { includePromo, effectiveDate });
      const { label: tat } = getTatInfo(data, 'axis', pid);
      axisSummary = {
        group: axisGrp,
        burgundyPrivate: rBp ? `${rBp.bp}:${rBp.pm}` : '-',
        magnusBurgundy: rM4b ? `${rM4b.bp}:${rM4b.pm}` : '-',
        atlas: rAtl ? `${rAtl.bp}:${rAtl.pm}` : '-',
        tat,
      };
    }

    const rH1 = getCardPartnerRatio(data, 'hsbc', 'travelone', pid);
    const rH2 = getCardPartnerRatio(data, 'hsbc', 'visa_platinum', pid);
    const hsbcSummary = rH1
      ? {
          tier1: `${rH1.bp}:${rH1.pm}`,
          tier2: rH2 ? `${rH2.bp}:${rH2.pm}` : '-',
          tat: getTatInfo(data, 'hsbc', pid).label,
        }
      : null;

    const rD1 = getCardPartnerRatio(data, 'hdfc', 'infinia', pid);
    const rD2 = getCardPartnerRatio(data, 'hdfc', 'regalia_gold', pid);
    const hdfcSummary = rD1
      ? {
          infiniaDcb: `${rD1.bp}:${rD1.pm}`,
          regaliaGoldBizPower: rD2 ? `${rD2.bp}:${rD2.pm}` : '-',
          tat: '0 to 3 days',
          aviosArbitrageNote:
            pid === 'british_airways_club' || pid === 'qatar_privilege_club'
              ? 'Route via Finnair Plus for 1:1 (Infinia/DCB) or 2:1 (Regalia Gold/Biz Power)!'
              : null,
        }
      : null;

    // Also include any custom/learned banks that support this partner
    const customBanks = {};
    for (const [bid, bank] of Object.entries(data.banks)) {
      if (['axis', 'hsbc', 'hdfc'].includes(bid)) continue;
      for (const [cid, card] of Object.entries(bank.cards || {})) {
        const rc = getCardPartnerRatio(data, bid, cid, pid);
        if (rc) {
          customBanks[`${bank.name} - ${card.name}`] = `${rc.bp}:${rc.pm}`;
        }
      }
    }

    return {
      partnerId: pid,
      partnerName: p.name,
      type: p.type,
      alliance: p.alliance,
      aviosEcosystem: Boolean(p.avios_ecosystem),
      typicalValueInr: p.typical_value_inr,
      axis: axisSummary,
      hsbc: hsbcSummary,
      hdfc: hdfcSummary,
      ...(Object.keys(customBanks).length ? { customBanks } : {}),
    };
  });

  return { alliance: allianceQuery, effectiveDate: effectiveDate || 'current (pre-2027)', count: programs.length, programs };
}

export function cardSummary(data, bankQuery, cardQuery, { includePromo = false, effectiveDate = null } = {}) {
  const { bankId, cardId, card } = resolveCard(data, bankQuery, cardQuery);
  const bank = data.banks[bankId];
  const caps = getEffectiveCardCaps(bankId, cardId, card, effectiveDate);

  const partnersByRatio = {};
  for (const [pid, p] of Object.entries(data.partners).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    const res = getCardPartnerRatio(data, bankId, cardId, pid, { includePromo, effectiveDate });
    if (!res) continue;
    const grp = bankId === 'axis' ? ` [Grp ${getAxisPartnerGroup(bank, pid)}]` : '';
    const key = `${res.bp}:${res.pm}${res.isPromo ? ' (PROMO)' : ''}`;
    if (!partnersByRatio[key]) partnersByRatio[key] = [];
    partnersByRatio[key].push(`${p.name}${grp}`);
  }

  return {
    bankId,
    bankName: bank.name,
    cardId,
    cardName: card.name,
    currency: card.currency,
    baseEarn: card.base_earn || null,
    portalFloorInr: card.portal_floor_inr ?? null,
    effectiveDate: effectiveDate || 'current (pre-2027)',
    caps,
    monthlyCapScope: card.monthly_cap_scope || null,
    monthlyRedemptionCountCap: card.monthly_redemption_count_cap ?? null,
    redemptionFeeInr: card.redemption_fee_inr ?? 0,
    expiryYears: card.expiry_years === undefined ? 'Verify bank T&Cs' : card.expiry_years === null ? 'Never expires' : `${card.expiry_years} years`,
    scheduledRevisions: card.scheduled_revisions || null,
    partnersByRatio,
  };
}

export function simulateTransfer(
  data,
  {
    bank: bankQuery,
    card: cardQuery,
    partner: partnerQuery,
    points = null,
    targetMiles = null,
    usedGroupA = 0,
    usedGroupB = 0,
    usedMonth = 0,
    usedPartnerMiles = 0,
    includePromo = false,
    effectiveDate = null,
  }
) {
  const { bankId, cardId, card } = resolveCard(data, bankQuery, cardQuery);
  const pids = resolvePartner(data, partnerQuery);
  if (!pids.length) {
    return { supported: false, error: `Unknown loyalty partner '${partnerQuery}'.` };
  }
  const pid = pids[0];
  const bank = data.banks[bankId];
  const partnerObj = data.partners[pid];

  const res = getCardPartnerRatio(data, bankId, cardId, pid, { includePromo, effectiveDate });
  if (!res) {
    return {
      supported: false,
      error: `${card.name} (${bank.name}) does not support transfers to ${partnerObj.name}.`,
    };
  }

  const { bp, pm, isPromo, revisionApplied } = res;
  const warnings = [];

  let pts = points !== null && points !== undefined ? Number(points) : null;
  if (pts === null && targetMiles !== null && targetMiles !== undefined) {
    const rawPts = Math.ceil((Number(targetMiles) * bp) / pm);
    pts = bankId === 'hdfc' ? Math.ceil(rawPts / 100) * 100 : Math.ceil(rawPts / bp) * bp;
  }
  if (pts === null || Number.isNaN(pts) || pts <= 0) {
    return { supported: false, error: 'Provide a positive points or targetMiles value.' };
  }

  if (bankId === 'hdfc' && pts % 100 !== 0) {
    warnings.push(`HDFC SmartBuy requires multiples of 100 points (requested ${pts.toLocaleString('en-IN')}).`);
  }

  const milesReceived = Math.floor((pts * pm) / bp);
  const { label: tatStr, maxDays: tatDays } = getTatInfo(data, bankId, pid);

  let minBankPts = 0;
  if (bankId === 'axis') {
    minBankPts = bank.general_rules.min_transfer_by_currency[card.currency] || 0;
  } else if (bankId === 'hdfc') {
    minBankPts = bank.general_rules.min_transfer_points || 100;
  }

  const special = bank.partner_special_rules?.[pid] || {};
  if (special.min_partner_miles_per_txn) {
    const reqPts = Math.ceil((special.min_partner_miles_per_txn * bp) / pm);
    if (reqPts > minBankPts) minBankPts = reqPts;
  }
  if (pts < minBankPts) {
    warnings.push(`BELOW MINIMUM: Requires at least ${minBankPts.toLocaleString('en-IN')} ${card.currency} (got ${pts.toLocaleString('en-IN')}).`);
  }

  const caps = getEffectiveCardCaps(bankId, cardId, card, effectiveDate);
  let maxAllowedPoints = null;
  let capBinding = null;
  let axisGroup = null;

  if (bankId === 'axis') {
    axisGroup = getAxisPartnerGroup(bank, pid);
    const grpCap = axisGroup === 'A' ? caps.annual_cap_group_a : caps.annual_cap_group_b;
    const grpUsed = axisGroup === 'A' ? Number(usedGroupA || 0) : Number(usedGroupB || 0);
    const remGrp = Math.max(0, grpCap - grpUsed);
    maxAllowedPoints = remGrp;
    capBinding = `Axis Group ${axisGroup} annual cap (${grpCap.toLocaleString('en-IN')}/yr; remaining ${remGrp.toLocaleString('en-IN')})`;
    if (special.annual_partner_miles_cap) {
      const remPartnerMiles = Math.max(0, special.annual_partner_miles_cap - Number(usedPartnerMiles || 0));
      const remPartnerPts = Math.floor((remPartnerMiles * bp) / pm);
      if (remPartnerPts < maxAllowedPoints) {
        maxAllowedPoints = remPartnerPts;
        capBinding = `${partnerObj.name} annual partner cap (${special.annual_partner_miles_cap.toLocaleString('en-IN')} miles/yr; remaining ${remPartnerMiles.toLocaleString('en-IN')} miles = ${remPartnerPts.toLocaleString('en-IN')} ${card.currency})`;
      }
    }
    if (pts > maxAllowedPoints) {
      warnings.push(
        `EXCEEDS CAP: Max transferable now is ${maxAllowedPoints.toLocaleString('en-IN')} ${card.currency} due to ${capBinding}.`
      );
    }
  } else if (bankId === 'hdfc' || caps.monthly_transfer_cap !== null) {
    const mc = caps.monthly_transfer_cap;
    if (mc !== null) {
      const remMo = Math.max(0, mc - Number(usedMonth || 0));
      maxAllowedPoints = remMo;
      capBinding = `${bank.name} monthly cap (${mc.toLocaleString('en-IN')}/mo; remaining ${remMo.toLocaleString('en-IN')})`;
      if (pts > maxAllowedPoints) {
        warnings.push(
          `EXCEEDS MONTHLY CAP: Max transferable this month is ${maxAllowedPoints.toLocaleString('en-IN')} pts due to ${capBinding}.`
        );
      }
    }
    if (card.monthly_redemption_count_cap) {
      warnings.push(
        `COUNT CAP: Counts toward ${card.name} limit of ${card.monthly_redemption_count_cap} redemptions/month.`
      );
    }
  } else if (caps.annual_cap_total !== null) {
    maxAllowedPoints = caps.annual_cap_total;
    capBinding = `${bank.name} annual cap (${caps.annual_cap_total.toLocaleString('en-IN')}/yr)`;
    if (pts > maxAllowedPoints) {
      warnings.push(`EXCEEDS ANNUAL CAP: Max ${maxAllowedPoints.toLocaleString('en-IN')} pts/yr.`);
    }
  }

  if (special.note) warnings.push(`PARTNER RULE: ${special.note}`);
  if (bankId === 'axis') {
    if (cardId === 'burgundy_private') {
      warnings.push('LINKING RULE (Burgundy Private): 1 ID/partner; email traveledge.support@axis.bank.in to change ID (3 working days).');
    } else {
      warnings.push('LINKING RULE (Axis): Updating a partner ID triggers a 5-working-day transfer lock and 60-day re-link cooldown.');
    }
  }

  const floorInr = (card.portal_floor_inr || 0) * pts;
  const floorPerMile = milesReceived > 0 ? floorInr / milesReceived : 0;

  return {
    supported: true,
    effectiveDate: effectiveDate || 'current (pre-2027)',
    revisionApplied,
    bank: bank.name,
    card: card.name,
    currency: card.currency,
    partner: partnerObj.name,
    axisGroup,
    ratio: `${bp}:${pm}${isPromo ? ' (PROMO)' : ''}`,
    bankPointsUsed: pts,
    partnerMilesReceived: milesReceived,
    portalFloorOpportunityCostInr: Number(floorInr.toFixed(2)),
    impliedFloorCostPerMileInr: Number(floorPerMile.toFixed(2)),
    minBankPointsRequired: minBankPts,
    maxAllowedPointsNow: maxAllowedPoints,
    capBinding,
    tat: tatStr,
    tatMaxWorkingDays: tatDays,
    warnings,
  };
}

export function optimizePortfolio(
  data,
  {
    targetPartner,
    targetMiles,
    holdings = [],
    maxTatDays = null,
    includePromo = false,
    effectiveDate = null,
  }
) {
  const pids = resolvePartner(data, targetPartner);
  if (!pids.length) {
    return { error: `No partner matched '${targetPartner}'.` };
  }
  const targetPid = pids[0];
  const targetPartnerObj = data.partners[targetPid];
  const targetIsAvios = Boolean(targetPartnerObj.avios_ecosystem);

  // Resolve Axis multi-card cap pooling by currency
  const axisHoldings = holdings.filter((h) => resolveBankId(data, h.bank) === 'axis');
  const axisCaps = axisHoldings.length
    ? computeAxisPortfolioCaps(
        data,
        axisHoldings.map((h) => h.card),
        { effectiveDate }
      )
    : null;

  const axisRemByCurr = {};
  if (axisCaps) {
    for (const [curr, info] of Object.entries(axisCaps.currencies)) {
      const sameCurrHoldings = axisHoldings.filter(
        (h) => resolveCard(data, 'axis', h.card).card.currency === curr
      );
      const usedA = Math.max(0, ...sameCurrHoldings.map((h) => Number(h.used_group_a ?? h.usedGroupA ?? 0)));
      const usedB = Math.max(0, ...sameCurrHoldings.map((h) => Number(h.used_group_b ?? h.usedGroupB ?? 0)));
      axisRemByCurr[curr] = {
        A: Math.max(0, info.annual_cap_group_a - usedA),
        B: Math.max(0, info.annual_cap_group_b - usedB),
        governingCard: info.governing_card_id,
      };
    }
  }

  const candidates = [];
  for (const h of holdings) {
    let resolved;
    try {
      resolved = resolveCard(data, h.bank, h.card);
    } catch {
      continue;
    }
    const { bankId, cardId, card } = resolved;
    const balance = Math.floor(Number(h.points || 0));
    if (balance <= 0) continue;

    // Evaluate direct transfer + HDFC Finnair Plus Avios arbitrage!
    const routePids = [targetPid];
    if (targetIsAvios && bankId === 'hdfc' && targetPid !== 'finnair_plus') {
      routePids.push('finnair_plus');
    }

    let bestOption = null;
    for (const rpid of routePids) {
      const res = getCardPartnerRatio(data, bankId, cardId, rpid, { includePromo, effectiveDate });
      if (!res) continue;
      const { bp, pm, isPromo, revisionApplied } = res;
      const { label: tatStr, maxDays: tatDays } = getTatInfo(data, bankId, rpid);
      if (maxTatDays !== null && maxTatDays !== undefined && tatDays > Number(maxTatDays)) {
        continue;
      }

      let availPts = balance;
      let capNote = 'Uncapped';
      let grp = null;
      const caps = getEffectiveCardCaps(bankId, cardId, card, effectiveDate);

      if (bankId === 'axis') {
        grp = getAxisPartnerGroup(data.banks.axis, rpid);
        const remGrp = axisRemByCurr[card.currency]?.[grp] ?? 0;
        availPts = Math.min(availPts, remGrp);
        capNote = `Axis Grp ${grp} rem ${remGrp.toLocaleString('en-IN')}`;
        const special = data.banks.axis.partner_special_rules?.[rpid] || {};
        if (special.annual_partner_miles_cap) {
          const remPm = Math.max(
            0,
            special.annual_partner_miles_cap - Number(h.used_partner_miles ?? h.usedPartnerMiles ?? 0)
          );
          availPts = Math.min(availPts, Math.floor((remPm * bp) / pm));
          capNote += ` & M&M rem ${remPm.toLocaleString('en-IN')} mi`;
        }
      } else if (bankId === 'hdfc') {
        const mc = caps.monthly_transfer_cap;
        if (mc !== null) {
          const remMo = Math.max(0, mc - Number(h.used_month ?? h.usedMonth ?? 0));
          availPts = Math.min(availPts, remMo);
          capNote = `HDFC monthly rem ${remMo.toLocaleString('en-IN')}`;
        }
        availPts = Math.floor(availPts / 100) * 100;
      } else if (caps.monthly_transfer_cap !== null) {
        const remMo = Math.max(0, caps.monthly_transfer_cap - Number(h.used_month ?? h.usedMonth ?? 0));
        availPts = Math.min(availPts, remMo);
        capNote = `Monthly rem ${remMo.toLocaleString('en-IN')}`;
      } else if (caps.annual_cap_total !== null) {
        availPts = Math.min(availPts, caps.annual_cap_total);
        capNote = `Annual cap ${caps.annual_cap_total.toLocaleString('en-IN')}`;
      }

      if (availPts <= 0) continue;

      const floor = card.portal_floor_inr || 0;
      const floorCostPerMile = (floor * bp) / pm;
      const exp = card.expiry_years;
      const expiryPenalty = exp === null ? 0.02 : exp >= 3 ? 0.01 : 0.0;
      const groupAPenalty = bankId === 'axis' && grp === 'A' ? 0.03 : 0.0;
      const countCapPenalty = card.monthly_redemption_count_cap ? 0.005 : 0.0;
      const score = floorCostPerMile + expiryPenalty + groupAPenalty + countCapPenalty;

      const opt = {
        score,
        floorCostPerMile: Number(floorCostPerMile.toFixed(3)),
        bankId,
        bankName: data.banks[bankId].name,
        cardId,
        cardName: card.name,
        currency: card.currency,
        routePid: rpid,
        routePartner: data.partners[rpid].name,
        isAviosArbitrage: rpid !== targetPid,
        bp,
        pm,
        isPromo,
        revisionApplied,
        availPts,
        balance,
        grp,
        capNote,
        tat: tatStr,
        tatDays,
      };
      if (!bestOption || opt.score < bestOption.score) {
        bestOption = opt;
      }
    }
    if (bestOption) candidates.push(bestOption);
  }

  candidates.sort((a, b) => a.score - b.score);

  let remainingMiles = Math.floor(Number(targetMiles || 0));
  const plan = [];
  const dynAxisRem = structuredClone(axisRemByCurr);

  for (const opt of candidates) {
    if (remainingMiles <= 0) break;
    let capAvail = opt.availPts;
    if (opt.bankId === 'axis') {
      capAvail = Math.min(capAvail, dynAxisRem[opt.currency]?.[opt.grp] ?? 0);
    }
    if (capAvail <= 0) continue;

    const { bp, pm } = opt;
    let neededPts = Math.ceil((remainingMiles * bp) / pm);
    neededPts = opt.bankId === 'hdfc' ? Math.ceil(neededPts / 100) * 100 : Math.ceil(neededPts / bp) * bp;

    let usePts = Math.min(capAvail, neededPts);
    usePts = opt.bankId === 'hdfc' ? Math.floor(usePts / 100) * 100 : Math.floor(usePts / bp) * bp;
    if (usePts <= 0) continue;

    let minPts = 0;
    if (opt.bankId === 'axis') {
      minPts = data.banks.axis.general_rules.min_transfer_by_currency[opt.currency] || 0;
      const sp = data.banks.axis.partner_special_rules?.[opt.routePid] || {};
      if (sp.min_partner_miles_per_txn) {
        minPts = Math.max(minPts, Math.ceil((sp.min_partner_miles_per_txn * bp) / pm));
      }
    } else if (opt.bankId === 'hdfc') {
      minPts = 100;
    }
    if (usePts < minPts) {
      if (capAvail >= minPts) {
        usePts = opt.bankId === 'hdfc' ? Math.ceil(minPts / 100) * 100 : minPts;
      } else {
        continue;
      }
    }

    const milesGot = Math.floor((usePts * pm) / bp);
    if (opt.bankId === 'axis') {
      dynAxisRem[opt.currency][opt.grp] -= usePts;
    }
    remainingMiles -= milesGot;

    const floorUnit = data.banks[opt.bankId].cards[opt.cardId].portal_floor_inr || 0;
    plan.push({
      step: plan.length + 1,
      bank: opt.bankName,
      card: opt.cardName,
      routePartner: opt.isAviosArbitrage ? `${opt.routePartner} -> 1:1 Avios` : opt.routePartner,
      isAviosArbitrage: opt.isAviosArbitrage,
      ratio: `${bp}:${pm}${opt.isPromo ? ' (PROMO)' : ''}${opt.revisionApplied ? ` (${opt.revisionApplied})` : ''}`,
      pointsUsed: usePts,
      milesReceived: milesGot,
      floorCostPerMileInr: Number(opt.floorCostPerMile.toFixed(2)),
      floorCostTotalInr: Number((usePts * floorUnit).toFixed(2)),
      capNote: opt.capNote,
      tat: opt.tat,
    });
  }

  const totalMilesGenerated = plan.reduce((s, p) => s + p.milesReceived, 0);
  const totalPortalFloorInr = Number(plan.reduce((s, p) => s + p.floorCostTotalInr, 0).toFixed(2));

  return {
    targetPartner: targetPartnerObj.name,
    targetMiles: Math.floor(Number(targetMiles || 0)),
    effectiveDate: effectiveDate || 'current (pre-2027)',
    maxTatDays: maxTatDays ?? null,
    steps: plan,
    totalMilesGenerated,
    shortfallMiles: Math.max(0, remainingMiles),
    totalPortalFloorOpportunityCostInr: totalPortalFloorInr,
    avgImpliedCostPerMileInr:
      totalMilesGenerated > 0 ? Number((totalPortalFloorInr / totalMilesGenerated).toFixed(2)) : null,
    axisPortfolioCapWarnings: axisCaps?.warnings || [],
  };
}

export function calculateNetYield({
  cashFareInr,
  awardTaxesInr = 0,
  transferFeeInr = 0,
  bankPointsUsed,
  partnerMiles = null,
  cardPortalFloorInr = null,
}) {
  const cash = Number(cashFareInr || 0);
  const taxes = Number(awardTaxesInr || 0);
  const fee = Number(transferFeeInr || 0);
  const pts = Number(bankPointsUsed || 0);
  if (!(pts > 0)) return { error: 'bankPointsUsed must be > 0' };

  const netSavingsInr = cash - taxes - fee;
  const effectiveInrPerBankPt = netSavingsInr / pts;
  const effectiveInrPerMile = partnerMiles && Number(partnerMiles) > 0 ? netSavingsInr / Number(partnerMiles) : null;

  let verdict = null;
  if (cardPortalFloorInr !== null && cardPortalFloorInr !== undefined) {
    const floor = Number(cardPortalFloorInr);
    const portalTotalValue = floor * pts;
    const beatsPortal = effectiveInrPerBankPt > floor;
    verdict = {
      cardPortalFloorInr: floor,
      portalBaselineValueInr: Number(portalTotalValue.toFixed(2)),
      netGainOverPortalInr: Number((netSavingsInr - portalTotalValue).toFixed(2)),
      multipleOverFloor: floor > 0 ? Number((effectiveInrPerBankPt / floor).toFixed(2)) : null,
      recommendation: beatsPortal
        ? `TRANSFER WINS: ₹${effectiveInrPerBankPt.toFixed(2)}/bank pt beats the ₹${floor.toFixed(2)}/pt portal floor by ${(floor > 0 ? effectiveInrPerBankPt / floor : 0).toFixed(2)}x.`
        : `PORTAL / CASH WINS: ₹${effectiveInrPerBankPt.toFixed(2)}/bank pt is BELOW the ₹${floor.toFixed(2)}/pt portal floor — book via bank travel portal (SmartBuy / Travel with Points) or pay cash instead of transferring!`,
    };
  }

  return {
    cashFareInr: cash,
    awardTaxesInr: taxes,
    transferFeeInr: fee,
    netSavingsInr: Number(netSavingsInr.toFixed(2)),
    bankPointsUsed: pts,
    effectiveInrPerBankPt: Number(effectiveInrPerBankPt.toFixed(2)),
    effectiveInrPerMile: effectiveInrPerMile !== null ? Number(effectiveInrPerMile.toFixed(2)) : null,
    verdict,
  };
}

export function readReferenceDoc(docName) {
  const safeMap = {
    axis: 'axis_bank_policy.md',
    axis_bank_policy: 'axis_bank_policy.md',
    hsbc: 'hsbc_bank_policy.md',
    hsbc_bank_policy: 'hsbc_bank_policy.md',
    hdfc: 'hdfc_bank_policy.md',
    hdfc_bank_policy: 'hdfc_bank_policy.md',
    alliances: 'airline_alliances_and_routes.md',
    routes: 'airline_alliances_and_routes.md',
    airline_alliances_and_routes: 'airline_alliances_and_routes.md',
    playbook: 'flight_award_search_playbook.md',
    flight_award_search_playbook: 'flight_award_search_playbook.md',
  };
  const key = String(docName || '')
    .toLowerCase()
    .replace(/\.md$/, '')
    .trim();
  const filename = safeMap[key];
  if (!filename) {
    return {
      error: `Unknown reference doc '${docName}'. Available: axis, hsbc, hdfc, alliances, playbook.`,
    };
  }
  const fullPath = path.join(REFERENCES_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return { error: `Reference file not found: ${filename}` };
  }
  return {
    docName: filename,
    content: fs.readFileSync(fullPath, 'utf8'),
  };
}

export function getMemoryOverview(data, learnedCards = []) {
  const partners = data.partners || {};
  const banksOut = [];

  for (const [bankId, bank] of Object.entries(data.banks || {})) {
    const cardsSummary = [];
    const bankPartnerIds = new Set();
    for (const [cid, card] of Object.entries(bank.cards || {})) {
      let pcount = 0;
      for (const pid of Object.keys(partners)) {
        if (getCardPartnerRatio(data, bankId, cid, pid)) {
          pcount++;
          bankPartnerIds.add(pid);
        }
      }
      cardsSummary.push({
        id: cid,
        name: card.name || cid,
        currency: card.currency || '',
        partnersCount: pcount,
        annualCap: card.annual_cap_total ?? null,
        groupACap: card.annual_cap_group_a ?? null,
        groupBCap: card.annual_cap_group_b ?? null,
        monthlyCap: card.monthly_transfer_cap ?? null,
        portalFloorInr: card.portal_floor_inr ?? null,
      });
    }

    const refCandidates = [`${bankId}_bank_policy.md`, `${bankId}_policy.md`];
    const refFile = refCandidates.find((f) => fs.existsSync(path.join(REFERENCES_DIR, f))) || '';

    banksOut.push({
      id: bankId,
      name: bank.name || bankId,
      sourceUrl: bank.source_url || '',
      capCycle: bank.cap_cycle || 'unknown',
      hasPartnerGroups: Boolean(bank.has_partner_groups),
      cardsCount: cardsSummary.length,
      partnersCount: bankPartnerIds.size,
      cards: cardsSummary,
      referenceFile: refFile,
    });
  }

  return {
    lastUpdated: data.last_updated || '',
    partnersCount: Object.keys(partners).length,
    airlinesCount: Object.values(partners).filter((p) => p.type === 'airline').length,
    hotelsCount: Object.values(partners).filter((p) => p.type === 'hotel').length,
    banks: banksOut,
    learnedCardsCount: learnedCards.length,
    referenceFiles: fs.existsSync(REFERENCES_DIR)
      ? fs.readdirSync(REFERENCES_DIR).filter((f) => f.endsWith('.md')).sort()
      : [],
  };
}

export function getBankMemoryDetail(data, bankId, learnedCards = []) {
  const bid = resolveBankId(data, bankId);
  if (!bid) {
    // Check if it's a learned card ID
    const lc = learnedCards.find((c) => c.id === bankId);
    if (lc) {
      return {
        id: lc.id,
        name: `${lc.bankName} — ${lc.cardName}`,
        capCycle: 'custom',
        sourceUrl: lc.sourceUrl || '',
        referenceFile: 'Learned Card Memory',
        markdown: String(lc.summary || '').replace(/<!--\s*STRUCTURED_POLICY_JSON[\s\S]*?-->/g, '').trim(),
        cardsCount: 1,
      };
    }
    return { error: `Bank '${bankId}' not found in memory` };
  }

  const bank = data.banks[bid];
  const refCandidates = [`${bid}_bank_policy.md`, `${bid}_policy.md`];
  const refFile = refCandidates.find((f) => fs.existsSync(path.join(REFERENCES_DIR, f))) || '';
  let markdown = '';
  if (refFile) {
    markdown = fs.readFileSync(path.join(REFERENCES_DIR, refFile), 'utf8');
  } else {
    // Generate summary markdown for dynamically learned banks
    const lines = [`# ${bank.name}`, ''];
    for (const [cid, card] of Object.entries(bank.cards || {})) {
      lines.push(`## ${card.name || cid}`);
      if (card.currency) lines.push(`- **Currency**: ${card.currency}`);
      if (card.portal_floor_inr != null) lines.push(`- **Portal Floor**: ₹${card.portal_floor_inr}/pt`);
      if (card.partner_ratios) {
        lines.push('\n| Partner | Ratio |');
        lines.push('|---|---|');
        for (const [pid, [bp, pm]] of Object.entries(card.partner_ratios)) {
          lines.push(`| ${data.partners[pid]?.name || pid} | ${bp}:${pm} |`);
        }
      }
      lines.push('');
    }
    markdown = lines.join('\n');
  }

  return {
    id: bid,
    name: bank.name || bid,
    capCycle: bank.cap_cycle || '',
    sourceUrl: bank.source_url || '',
    referenceFile: refFile,
    markdown,
    cardsCount: Object.keys(bank.cards || {}).length,
  };
}
