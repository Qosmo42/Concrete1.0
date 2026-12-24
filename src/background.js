import { evaluate } from "./engine.js";
import { getSettings, getAmexOverride, getAllOffers, refreshFeed } from "./storage.js";

const tabState = new Map(); // tabId -> { host, currency, amexSeen, isCheckout }

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function computeFor(signals, extra = {}) {
  const settings = await getSettings();
  const offers = await getAllOffers(settings);
  const override = await getAmexOverride(signals.host);
  const amexStatus = override || (signals.amexSeen ? "seen" : "unknown");
  const result = evaluate(settings, {
    host: signals.host,
    currency: extra.currency || signals.currency || "EUR",
    amexStatus,
    revolutPay: !!signals.revolutPay,
    amountEur: extra.amountEur || 100,
    date: new Date(),
  }, offers);
  return { ...result, amexStatus, signals, settings };
}

// Ce que la bulle affiche sur la page : la carte conseillée et, s'il y en a une, l'offre du site.
function offerLabel(card, offer) {
  if (offer.rates && offer.rates[card.id] != null) return `${offer.rates[card.id]} pts/€`;
  if (offer.multiplier != null) return `×${offer.multiplier}`;
  if (offer.bonusPoints != null) return `+${offer.bonusPoints}`;
  if (offer.cashback) return offer.cashback.fixedEur != null ? `${offer.cashback.fixedEur} €` : `${Math.round(offer.cashback.percent * 100)} %`;
  return "offre";
}
function noticeFor(r, signals) {
  const b = r.best;
  const withOffer = b.offer ? b : r.ranked.find((x) => x.offer);
  const o = withOffer && withOffer.offer;
  return {
    name: b.card.name, issuer: b.card.issuer, miles: b.miles, isCheckout: !!signals.isCheckout,
    feeWarning: b.feeEur > 0 ? `${b.feeEur.toFixed(2).replace(".", ",")} € de frais de change avec cette carte.` : null,
    offer: o ? { label: offerLabel(withOffer.card, o), via: o.via, issuer: o.issuer, merchant: o.merchant, endDate: o.endDate || null } : null,
  };
}

async function updateBadge(tabId) {
  const signals = tabState.get(tabId);
  if (!signals) return chrome.action.setBadgeText({ tabId, text: "" });
  const { best } = await computeFor(signals);
  if (!best) return chrome.action.setBadgeText({ tabId, text: "" });
  const isAmex = best.card.issuer === "amex";
  // Une offre active sur le site s'affiche en vert.
  await chrome.action.setBadgeText({ tabId, text: (isAmex ? "AMX" : "REV") + (best.offer ? "+" : "") });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: best.offer ? "#0E9F6E" : isAmex ? "#2E77BB" : "#191C1F" });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "signals" && sender.tab) {
      const signals = { ...msg.signals, host: hostOf(sender.tab.url) };
      tabState.set(sender.tab.id, signals);
      await updateBadge(sender.tab.id);
      const r = await computeFor(signals);
      sendResponse({ notice: r.settings.showBubble !== false && r.best ? noticeFor(r, signals) : null });
    } else if (msg.type === "getTabResult") {
      const signals = tabState.get(msg.tabId) || { host: hostOf(msg.url), currency: "EUR", amexSeen: false, isCheckout: false };
      sendResponse(await computeFor(signals, msg.extra || {}));
    } else if (msg.type === "refreshBadge") {
      await updateBadge(msg.tabId);
      sendResponse({ ok: true });
    } else if (msg.type === "refreshFeed") {
      const s = await getSettings();
      await refreshFeed(s.offersFeedUrl);
      sendResponse({ ok: true });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => tabState.delete(tabId));
chrome.storage.onChanged.addListener(() => {
  for (const tabId of tabState.keys()) updateBadge(tabId);
});

// Le flux d'offres partagé est relu toutes les 6 heures.
chrome.alarms.create("feed", { periodInMinutes: 360 });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "feed") refreshFeed((await getSettings()).offersFeedUrl);
});

chrome.runtime.onInstalled.addListener(async (d) => {
  refreshFeed((await getSettings()).offersFeedUrl);
  if (d.reason === "install") chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(async () => refreshFeed((await getSettings()).offersFeedUrl));
