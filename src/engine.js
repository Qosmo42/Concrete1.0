import { CARD_PRESETS } from "./cards.js";

export function getCards(settings) {
  const all = { ...CARD_PRESETS };
  for (const c of settings.customCards || []) all[c.id] = c;
  return (settings.ownedCards || []).map((id) => all[id]).filter(Boolean);
}

const cleanHost = (host) => (host || "").toLowerCase().replace(/^www\d?\./, "");

function hostStartsWith(host, patterns = []) {
  const h = cleanHost(host);
  return patterns.some((p) => h.startsWith(p) || h.includes("." + p));
}

// "nike.com" correspond à nike.com, www.nike.com, store.nike.com
export function domainMatches(host, domains = []) {
  const h = cleanHost(host);
  return domains.some((d) => {
    d = cleanHost(d);
    return h === d || h.endsWith("." + d);
  });
}

export function isWeekend(date = new Date()) {
  const d = date.getDay();
  return d === 0 || d === 6;
}

function toIsoDay(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isOfferActive(offer, date = new Date()) {
  const today = toIsoDay(date);
  if (offer.startDate && today < offer.startDate) return false;
  if (offer.endDate && today > offer.endDate) return false;
  return true;
}

// Convertit un taux exprimé dans l'unité de la carte (points ou miles) en miles par euro.
function unitToMiles(card, unitsPerEuro, settings) {
  if (card.milesPerEuro != null) return unitsPerEuro; // cartes à miles directs
  const ratio = card.issuer === "revolut" ? settings.revolutToMiles : settings.amexMrToMiles;
  return unitsPerEuro * ratio;
}

export function baseMilesPerEuro(card, host, settings) {
  if (card.bonus && hostStartsWith(host, card.bonus.domains)) {
    return { rate: card.bonus.milesPerEuro, bonus: true };
  }
  if (card.milesPerEuro != null) return { rate: card.milesPerEuro, bonus: false };
  return { rate: unitToMiles(card, card.pointsPerEuro, settings), bonus: false };
}

export function fxFeeRate(card, ctx, settings) {
  const foreign = ctx.currency && ctx.currency !== "EUR";
  if (!foreign) return 0;
  const fx = card.fx || { base: 0 };
  let r = fx.base || 0;
  if (isWeekend(ctx.date)) r += fx.weekend || 0;
  if (card.issuer === "revolut" && settings.revolutOverLimit) r += fx.overLimit || 0;
  return r;
}

/**
 * Offre :
 * { id, merchant, domains: ["nike.com"], issuer: "revolut" | "amex",
 *   rates: { revolut_ultra: 20, revolut_metal: 10 },   // points (ou miles pour les cartes à miles directs) par €
 *   multiplier: 5,                                      // ou : multiplicateur appliqué au taux de base de la formule
 *   stacksWithBase: true,                               // par défaut : boost + taux de base ; false si le taux est déjà le total
 *   spendCapEur,                                        // dépense max qui profite du multiplicateur
 *   bonusPoints: 2000, minSpendEur: 250,                 // bonus fixe (points ou miles) dès un montant d'achat
 *   cashback: { percent, fixedEur, minSpendEur, capEur }, // affiché pour info, ne compte pas dans le classement
 *   via: "card" | "app" | "revolut_pay" | "unknown",    // "app" = passer par l'appli (ex. Magasins Revolut)
 *   eurOnly, startDate, endDate (AAAA-MM-JJ), source }
 */
export function offersFor(card, ctx, offers = []) {
  return offers.filter((o) =>
    o.issuer === card.issuer &&
    domainMatches(ctx.host, o.domains) &&
    isOfferActive(o, ctx.date) &&
    (o.multiplier != null || (o.rates && o.rates[card.id] != null) || o.bonusPoints != null || o.cashback) &&
    !(o.eurOnly && ctx.currency && ctx.currency !== "EUR")
  );
}

function scoreCard(card, ctx, settings, amount, offer) {
  const base = baseMilesPerEuro(card, ctx.host, settings);
  let miles = amount * base.rate;
  let offerRate = null;

  let offerUnits = null;
  if (offer && offer.rates && offer.rates[card.id] != null) offerUnits = offer.rates[card.id];
  else if (offer && offer.multiplier != null) offerUnits = (card.pointsPerEuro ?? card.milesPerEuro) * offer.multiplier;
  if (offerUnits != null) {
    offerRate = unitToMiles(card, offerUnits, settings);
    const boosted = offer.spendCapEur ? Math.min(amount, offer.spendCapEur) : amount;
    // Par défaut, le boost s'ajoute au taux de base de la carte (Revolut : « RevPoints supplémentaires »).
    // stacksWithBase: false pour une offre dont le taux affiché est déjà le total.
    if (offer.stacksWithBase === false) miles = boosted * offerRate + (amount - boosted) * base.rate;
    else miles = amount * base.rate + boosted * offerRate;
  }

  let cashbackEur = 0;
  const cb = offer && offer.cashback;
  if (cb && amount >= (cb.minSpendEur || 0)) {
    cashbackEur = cb.fixedEur != null ? cb.fixedEur : amount * (cb.percent || 0);
    if (cb.capEur != null) cashbackEur = Math.min(cashbackEur, cb.capEur);
  }

  let bonusMiles = 0;
  if (offer && offer.bonusPoints != null && amount >= (offer.minSpendEur || 0)) {
    bonusMiles = unitToMiles(card, offer.bonusPoints, settings);
    miles += bonusMiles;
  }

  const feeRate = fxFeeRate(card, ctx, settings);
  const feeEur = amount * feeRate;
  return {
    card, excluded: false, bonus: base.bonus, offer: offer || null,
    rate: offerRate ?? base.rate, feeRate, feeEur, cashbackEur, bonusMiles: Math.round(bonusMiles),
    miles: Math.round(miles),
  };
}

// Classement : le plus de miles d'abord ; à égalité, le moins de frais de change.
function byMiles(a, b) {
  return b.miles - a.miles || a.feeEur - b.feeEur || b.cashbackEur - a.cashbackEur;
}

/**
 * ctx = { host, currency, amexStatus: "seen" | "unknown" | "refused" | "accepted", amountEur, date }
 * offers = offres perso + offres du flux partagé
 */
export function evaluate(settings, ctx, offers = []) {
  const amount = ctx.amountEur > 0 ? ctx.amountEur : 100;
  const results = getCards(settings).map((card) => {
    if (card.issuer === "amex" && ctx.amexStatus === "refused") {
      return { card, excluded: true, reason: "Amex refusée sur ce site" };
    }
    // Revolut Pay rapporte au moins 2 fois les RevPoints de la formule chez tous les marchands qui l'acceptent.
    const extra = [];
    if (ctx.revolutPay && card.issuer === "revolut" && settings.revolutPayMultiplier > 1) {
      extra.push({ id: "auto_revolut_pay", merchant: "Revolut Pay", issuer: "revolut", domains: [ctx.host],
        multiplier: settings.revolutPayMultiplier, via: "revolut_pay", source: "auto", stacksWithBase: false });
    }
    // On garde, pour chaque carte, la meilleure option : sans offre ou avec l'une des offres actives.
    const options = [null, ...offersFor(card, ctx, offers), ...extra].map((o) => scoreCard(card, ctx, settings, amount, o));
    return options.sort(byMiles)[0];
  });

  const ranked = results.filter((r) => !r.excluded).sort(byMiles);
  const excluded = results.filter((r) => r.excluded);
  const best = ranked[0] || null;

  const warnings = [];
  if (best?.offer?.via === "revolut_pay") {
    warnings.push("Paie avec le bouton Revolut Pay (pas en saisissant ta carte) pour obtenir le bonus.");
  } else if (best?.offer?.via === "app") {
    warnings.push(best.card.issuer === "revolut"
      ? "Active l'offre dans l'appli Revolut (RevPoints > Magasins) et ouvre le site depuis l'appli avant de payer."
      : "Passe par l'appli de ta carte pour obtenir le bonus.");
  } else if (best?.offer?.via === "unknown") {
    warnings.push("Vérifie dans l'appli si le bonus exige de passer par elle.");
  }
  if (best?.offer && best.card.issuer === "amex" && (best.cashbackEur > 0 || best.bonusMiles > 0)) {
    warnings.push("Inscris ta carte à l'offre Amex avant de payer.");
  }
  if (best && best.card.issuer === "amex" && ctx.amexStatus === "unknown") {
    warnings.push("Vérifie que le site accepte American Express.");
  }
  if (best && best.feeEur > 0) {
    warnings.push(`Attention : ${best.feeEur.toFixed(2).replace(".", ",")} € de frais de change avec cette carte.`);
  }

  // Écart de miles avec la 2e carte.
  const deltaMiles = ranked.length > 1 ? ranked[0].miles - ranked[1].miles : null;
  return { best, ranked, excluded, warning: warnings.join(" ") || null, warnings, amount, deltaMiles };
}
