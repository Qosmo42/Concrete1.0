import { setAmexOverride, getSettings, saveSettings } from "../src/storage.js";
import { getCards } from "../src/engine.js";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "XOF", "CAD", "JPY", "MAD", "AED", "THB", "Autre"];
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => Math.abs(n).toFixed(2).replace(".", ",") + " €";
const mi = (n) => n.toLocaleString("fr-FR");
const pct = (r) => (r * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " %";
const VIA = { app: "via l'appli", card: "paiement direct", revolut_pay: "avec Revolut Pay", unknown: "condition à vérifier" };

const AMEX_LABELS = {
  seen: "✅ logo Amex détecté",
  accepted: "✅ acceptée (ton avis)",
  refused: "⛔ refusée (ton avis)",
  unknown: "❔ non détectée",
};

let tab, currencyOverride = null;

for (const c of CURRENCIES) {
  const o = document.createElement("option");
  o.value = c === "Autre" ? "OTHER" : c; o.textContent = c;
  $("currency").appendChild(o);
}

function offerTag(x) {
  if (!x.offer) return "";
  const parts = [`Offre ${esc(x.offer.merchant || "")}`];
  const baseUnits = x.card.pointsPerEuro ?? x.card.milesPerEuro;
  const fmt = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  let boostUnits = null;
  if (x.offer.rates && x.offer.rates[x.card.id] != null) boostUnits = x.offer.rates[x.card.id];
  else if (x.offer.multiplier != null) boostUnits = baseUnits * x.offer.multiplier;
  if (boostUnits != null) {
    parts.push(x.offer.stacksWithBase === false ? `${fmt(boostUnits)} pts/€` : `${fmt(boostUnits)} + ${fmt(baseUnits)} pts/€`);
  }
  if (x.bonusMiles) parts.push(`+${mi(x.bonusMiles)} miles bonus`);
  if (x.cashbackEur) parts.push(`${eur(x.cashbackEur)} remboursés (non compté)`);
  parts.push(VIA[x.offer.via] || "");
  if (x.offer.endDate) parts.push(`jusqu'au ${new Date(x.offer.endDate).toLocaleDateString("fr-FR")}`);
  return `<div class="tag">${parts.filter(Boolean).join(" · ")}</div>`;
}

async function render() {
  const extra = { amountEur: Number($("amount").value) || 100 };
  if (currencyOverride) extra.currency = currencyOverride;
  const r = await chrome.runtime.sendMessage({ type: "getTabResult", tabId: tab.id, url: tab.url, extra });

  $("host").textContent = r.signals.host || "—";
  const cur = currencyOverride || r.signals.currency || "EUR";
  $("currency").value = CURRENCIES.includes(cur) ? cur : "OTHER";
  $("amexStatus").textContent = AMEX_LABELS[r.amexStatus] || AMEX_LABELS.unknown;

  const w = $("winner");
  if (!r.best) {
    w.className = "winner empty";
    w.innerHTML = `<div class="title">Aucune carte configurée</div><div class="sub">Ouvre les réglages pour ajouter tes cartes.</div>`;
  } else {
    const b = r.best;
    w.className = "winner " + b.card.issuer + (b.offer ? " has-offer" : "");
    w.innerHTML = `
      <div class="kicker">Paie avec</div>
      <div class="title">${esc(b.card.name)}</div>
      <div class="sub"><b>${mi(b.miles)} miles</b> pour ${r.amount} €${b.bonus ? " · bonus partenaire" : ""}</div>
      ${r.deltaMiles != null && r.deltaMiles > 0 ? `<div class="delta">+${mi(r.deltaMiles)} miles de plus qu'avec ${esc(r.ranked[1].card.name)}</div>` : ""}
      ${offerTag(b)}
      ${r.warnings.map((m) => `<div class="warn">${esc(m)}</div>`).join("")}`;
  }

  const ol = $("ranking");
  ol.innerHTML = "";
  for (const x of r.ranked) {
    const li = document.createElement("li");
    li.className = x === r.ranked[0] ? "top" : "";
    li.innerHTML = `
      <div class="name">${esc(x.card.name)}</div>
      <div class="meta">${x.feeEur > 0 ? `frais de change ${pct(x.feeRate)} (${eur(x.feeEur)})` : "sans frais"}</div>
      ${offerTag(x)}
      <div class="net pos">${mi(x.miles)} <small>miles</small></div>`;
    ol.appendChild(li);
  }
  for (const x of r.excluded) {
    const li = document.createElement("li");
    li.className = "excluded";
    li.innerHTML = `<div class="name">${esc(x.card.name)}</div><div class="meta">${esc(x.reason)}</div>`;
    ol.appendChild(li);
  }
}

async function setAmex(value) {
  const host = new URL(tab.url).hostname.replace(/^www\./, "");
  await setAmexOverride(host, value);
  await chrome.runtime.sendMessage({ type: "refreshBadge", tabId: tab.id });
  render();
}

// ---------- Ajout rapide d'une offre ----------
async function fillCardSelect() {
  const settings = await getSettings();
  $("oCard").innerHTML = "";
  for (const c of getCards(settings)) {
    const o = document.createElement("option");
    o.value = c.id; o.textContent = c.name; o.dataset.issuer = c.issuer;
    $("oCard").appendChild(o);
  }
}

$("oType").onchange = () => {
  const cb = $("oType").value === "bonus";
  $("rateFields").hidden = cb; $("cbFields").hidden = !cb;
};

const num = (id) => { const v = parseFloat($(id).value); return isNaN(v) ? null : v; };

$("saveOffer").onclick = async () => {
  const sel = $("oCard").selectedOptions[0];
  if (!sel) return;
  const host = new URL(tab.url).hostname.replace(/^www\./, "");
  const offer = {
    id: "perso_" + Date.now(), merchant: host.split(".")[0].replace(/^./, (c) => c.toUpperCase()),
    domains: [host], issuer: sel.dataset.issuer, via: $("oVia").value, source: "perso",
  };
  if ($("oType").value === "rate") {
    if (num("oRate") == null) return alert("Indique le nombre de points par €.");
    offer.rates = { [sel.value]: num("oRate") };
    if (num("oSpendCap") != null) offer.spendCapEur = num("oSpendCap");
  } else {
    if (num("oBonus") == null) return alert("Indique le nombre de points ou miles bonus.");
    offer.bonusPoints = num("oBonus");
    if (num("oMin") != null) offer.minSpendEur = num("oMin");
    if (offer.issuer === "amex") offer.eurOnly = true;
  }
  if ($("oEnd").value) offer.endDate = $("oEnd").value;

  const settings = await getSettings();
  settings.myOffers = [...(settings.myOffers || []), offer];
  await saveSettings(settings);
  $("addOffer").open = false;
  await chrome.runtime.sendMessage({ type: "refreshBadge", tabId: tab.id });
  render();
};

$("amount").addEventListener("input", render);
$("currency").addEventListener("change", (e) => { currencyOverride = e.target.value; render(); });
$("amexYes").onclick = () => setAmex("accepted");
$("amexNo").onclick = () => setAmex("refused");
$("openOptions").onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
fillCardSelect();
render();
