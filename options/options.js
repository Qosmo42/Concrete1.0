import { CARD_PRESETS } from "../src/cards.js";
import { getSettings, saveSettings, getFeed, getAllOffers } from "../src/storage.js";
import { isOfferActive } from "../src/engine.js";

const $ = (id) => document.getElementById(id);
let settings = await getSettings();

function describe(card) {
  if (card.milesPerEuro != null) {
    const b = card.bonus ? ` (${card.bonus.milesPerEuro} chez AF/KLM/Transavia/Hertz)` : "";
    return `${String(card.milesPerEuro).replace(".", ",")} mile/€${b}`;
  }
  const per = card.pointsPerEuro >= 1 ? `${card.pointsPerEuro} pt/€` : `1 pt / ${Math.round(1 / card.pointsPerEuro)} €`;
  const fx = card.fx?.base ? ` · ${(card.fx.base * 100).toFixed(1).replace(".", ",")} % hors €` : "";
  return per + fx;
}

function cardCheckbox(card, container) {
  const label = document.createElement("label");
  label.className = "check";
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = settings.ownedCards.includes(card.id);
  cb.onchange = () => {
    const set = new Set(settings.ownedCards);
    cb.checked ? set.add(card.id) : set.delete(card.id);
    settings.ownedCards = [...set];
    save();
  };
  label.append(cb, ` ${card.name} `);
  const small = document.createElement("small");
  small.textContent = describe(card);
  label.append(small);
  container.appendChild(label);
}

function renderCards() {
  $("revolutCards").innerHTML = ""; $("amexCards").innerHTML = ""; $("customList").innerHTML = "";
  for (const c of Object.values(CARD_PRESETS)) {
    cardCheckbox(c, c.issuer === "revolut" ? $("revolutCards") : $("amexCards"));
  }
  if (settings.customCards.length) {
    const h = document.createElement("h3"); h.textContent = "Personnalisées";
    $("customList").appendChild(h);
    for (const c of settings.customCards) {
      cardCheckbox(c, $("customList"));
      const del = document.createElement("button");
      del.textContent = "Supprimer"; del.className = "small";
      del.onclick = () => {
        settings.customCards = settings.customCards.filter((x) => x.id !== c.id);
        settings.ownedCards = settings.ownedCards.filter((id) => id !== c.id);
        save(); renderCards();
      };
      $("customList").lastChild.appendChild(del);
    }
  }
}

const NUMS = ["revolutToMiles", "amexMrToMiles", "revolutPayMultiplier"];
const BOOLS = ["revolutOverLimit", "showBubble"];
for (const k of NUMS) {
  $(k).value = settings[k];
  $(k).oninput = () => { const v = parseFloat($(k).value); if (!isNaN(v)) { settings[k] = v; save(); } };
}
for (const k of BOOLS) {
  $(k).checked = settings[k];
  $(k).onchange = () => { settings[k] = $(k).checked; save(); };
}

$("addCustom").onclick = () => {
  const name = $("cName").value.trim();
  const rate = parseFloat($("cRate").value);
  if (!name || isNaN(rate)) return alert("Indique au moins un nom et un nombre de miles par €.");
  const fx = (parseFloat($("cFx").value) || 0) / 100;
  const card = { id: "custom_" + Date.now(), issuer: $("cIssuer").value, name, milesPerEuro: rate, fx: { base: fx, weekend: 0, overLimit: 0 } };
  settings.customCards = [...settings.customCards, card];
  settings.ownedCards = [...settings.ownedCards, card.id];
  ["cName", "cRate", "cFx"].forEach((id) => ($(id).value = ""));
  save(); renderCards();
};

async function renderOverrides() {
  const { amexOverrides = {} } = await chrome.storage.local.get("amexOverrides");
  const n = Object.keys(amexOverrides).length;
  $("overrideCount").textContent = n ? `${n} site(s) marqué(s) à la main.` : "Aucun site marqué pour l'instant.";
}
$("resetOverrides").onclick = async () => { await chrome.storage.local.remove("amexOverrides"); renderOverrides(); };

let t;
async function save() {
  await saveSettings(settings);
  $("saved").classList.add("on");
  clearTimeout(t); t = setTimeout(() => $("saved").classList.remove("on"), 1200);
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const VIA = { app: "Via l'appli", card: "Paiement direct", revolut_pay: "Revolut Pay", unknown: "À vérifier" };
const CARD_NAMES = Object.fromEntries(Object.values(CARD_PRESETS).map((c) => [c.id, c.name]));

function describeOffer(o) {
  const parts = [];
  if (o.rates) for (const [id, v] of Object.entries(o.rates)) parts.push(`${CARD_NAMES[id] || id} : ${v} pts/€`);
  if (o.multiplier != null) parts.push(`×${o.multiplier} (${o.multiplier} pts/€ en Ultra)`);
  if (o.domainToCheck) parts.push("adresse du site à confirmer");
  if (o.note) parts.push(o.note);
  if (o.spendCapEur) parts.push(`jusqu'à ${o.spendCapEur} € dépensés`);
  if (o.bonusPoints != null) parts.push(`+${o.bonusPoints} points/miles${o.minSpendEur ? ` dès ${o.minSpendEur} €` : ""}`);
  if (o.cashback) {
    const c = o.cashback;
    parts.push(c.fixedEur != null ? `${c.fixedEur} € remboursés` : `${(c.percent * 100).toFixed(1).replace(".", ",")} % remboursés`);
    if (c.minSpendEur) parts.push(`dès ${c.minSpendEur} €`);
    if (c.capEur != null) parts.push(`max ${c.capEur} €`);
  }
  return parts.join(" · ");
}

async function renderOffers() {
  const feed = await getFeed();
  const rows = (await getAllOffers(settings)).map((o) => ({ ...o, mine: o.source === "perso" }));
  const body = $("offersBody");
  body.innerHTML = rows.length ? "" : `<tr><td colspan="5" class="muted">Aucune offre pour l'instant.</td></tr>`;
  for (const o of rows) {
    const tr = document.createElement("tr");
    if (!isOfferActive(o)) tr.className = "expired";
    tr.innerHTML = `
      <td><b>${esc(o.merchant)}</b><span class="src">${esc(o.source || "")}</span><br><small class="muted">${esc(o.domains.join(", "))}</small></td>
      <td>${esc(o.issuer === "amex" ? "Amex" : "Revolut")}<br><small>${esc(describeOffer(o))}</small></td>
      <td>${esc(VIA[o.via] || "À vérifier")}</td>
      <td>${o.endDate ? esc(new Date(o.endDate).toLocaleDateString("fr-FR")) : "—"}</td>
      <td></td>`;
    if (o.mine) {
      const del = document.createElement("button");
      del.textContent = "Supprimer"; del.className = "small";
      del.onclick = () => { settings.myOffers = settings.myOffers.filter((x) => x.id !== o.id); save(); renderOffers(); };
      tr.lastElementChild.appendChild(del);
    }
    body.appendChild(tr);
  }
  $("feedStatus").textContent = feed.error ? `Erreur du flux : ${feed.error}`
    : feed.fetchedAt ? `${feed.offers.length} offre(s) du flux, mises à jour le ${new Date(feed.fetchedAt).toLocaleString("fr-FR")}.`
    : "Aucun flux configuré.";
}

$("offersFeedUrl").value = settings.offersFeedUrl || "";
$("offersFeedUrl").onchange = () => { settings.offersFeedUrl = $("offersFeedUrl").value.trim(); save(); };
$("refreshFeed").onclick = async () => {
  settings.offersFeedUrl = $("offersFeedUrl").value.trim();
  await save();
  $("feedStatus").textContent = "Mise à jour…";
  await chrome.runtime.sendMessage({ type: "refreshFeed" });
  renderOffers();
};

renderCards();
renderOverrides();
renderOffers();
