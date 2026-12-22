import { loadBasePolicies } from './pointsOptimizer.js';

const baseData = loadBasePolicies();

/**
 * Backward-compatible summary object derived directly from data/bank_policies.json
 * (used by /api/health and fallback paths).
 */
export const BANK_KNOWLEDGE = Object.fromEntries(
  Object.entries(baseData.banks).map(([bankId, bank]) => [
    bankId,
    {
      bankName: bank.name,
      sourceUrl: bank.source_url,
      capCycle: bank.cap_cycle,
      hasPartnerGroups: bank.has_partner_groups,
      cardsCount: Object.keys(bank.cards || {}).length,
      generalRules: bank.general_rules || {},
      partnerGroups: bank.partner_groups || null,
      partnerSpecialRules: bank.partner_special_rules || {},
    },
  ])
);

export const ALLIANCE_MAP = (() => {
  const map = {};
  for (const p of Object.values(baseData.partners || {})) {
    const key = p.type === 'hotel' ? 'Hotel Loyalty Programs' : p.alliance || 'Non-Alliance';
    if (!map[key]) map[key] = [];
    map[key].push(p.name);
  }
  return map;
})();
