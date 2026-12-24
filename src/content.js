// Détecte la devise, la présence d'American Express et les pages de paiement.
(() => {
  const SYMBOLS = [
    ["EUR", /€|\bEUR\b/g], ["USD", /US\$|\$|\bUSD\b/g], ["GBP", /£|\bGBP\b/g],
    ["CHF", /\bCHF\b/g], ["XOF", /\bFCFA\b|\bXOF\b/g], ["JPY", /¥|\bJPY\b/g],
    ["CAD", /\bCAD\b|CA\$/g], ["MAD", /\bMAD\b|\bDH\b/g],
  ];

  function findInJson(obj, key) {
    if (!obj || typeof obj !== "object") return null;
    if (typeof obj[key] === "string") return obj[key];
    for (const v of Object.values(obj)) {
      const r = findInJson(v, key);
      if (r) return r;
    }
    return null;
  }

  function detectCurrency() {
    const meta = document.querySelector(
      'meta[property="product:price:currency"], meta[property="og:price:currency"], meta[itemprop="priceCurrency"], [itemprop="priceCurrency"]'
    );
    const metaVal = meta && (meta.getAttribute("content") || meta.textContent);
    if (metaVal && /^[A-Z]{3}$/.test(metaVal.trim())) return metaVal.trim();

    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const c = findInJson(JSON.parse(s.textContent), "priceCurrency");
        if (c && /^[A-Z]{3}$/.test(c)) return c;
      } catch { /* JSON invalide, on ignore */ }
    }

    const text = (document.body?.innerText || "").slice(0, 60000);
    let best = null, bestCount = 0;
    for (const [code, re] of SYMBOLS) {
      const n = (text.match(re) || []).length;
      if (n > bestCount) { best = code; bestCount = n; }
    }
    return best || "EUR";
  }

  function detectAmex() {
    const re = /american\s*express|\bamex\b/i;
    if (re.test((document.body?.innerText || "").slice(0, 80000))) return true;
    for (const el of document.querySelectorAll("img, svg, [aria-label], [title], iframe")) {
      const hay = [el.getAttribute("alt"), el.getAttribute("src"), el.getAttribute("aria-label"),
        el.getAttribute("title"), el.getAttribute("class"), el.getAttribute("data-card-type")].join(" ");
      if (re.test(hay)) return true;
    }
    return false;
  }

  function detectRevolutPay() {
    const re = /revolut\s*pay/i;
    for (const el of document.querySelectorAll("button, a, img, svg, [aria-label], [title], iframe, [class*='revolut' i], [id*='revolut' i]")) {
      const hay = [el.textContent?.slice(0, 80), el.getAttribute("alt"), el.getAttribute("aria-label"), el.getAttribute("title"),
        el.getAttribute("src"), el.getAttribute("class"), el.getAttribute("id")].join(" ");
      if (re.test(hay) || /revolut\.com\/(pay|checkout)|merchant\.revolut/i.test(hay)) return true;
    }
    return false;
  }

  function detectCheckout() {
    const url = location.href.toLowerCase();
    if (/checkout|paiement|payment|panier|commande|cart|basket|booking|reservation|pay\b/.test(url)) return true;
    return !!document.querySelector(
      'input[autocomplete="cc-number"], input[name*="cardnumber" i], input[name*="card_number" i], iframe[src*="stripe"], iframe[src*="adyen"], iframe[src*="checkout.com"]'
    );
  }

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Bulle sur la page ----------
  const COLORS = { revolut: "#191C1F", amex: "#2E77BB", offer: "#0E9F6E" };
  const SEEN_MS = 30 * 60 * 1000;          // déjà vue depuis moins de 30 min : on démarre en bulle réduite
  const HIDE_MS = 7 * 24 * 3600 * 1000;    // « Masquer sur ce site » : 7 jours
  const hostKey = location.hostname.replace(/^www\./, "");
  let ui = null;                            // { root, state }
  let lastData = null;

  async function getLocal(key) {
    try { return (await chrome.storage.local.get(key))[key] || {}; } catch { return {}; }
  }
  async function setLocal(key, host, value) {
    try { const m = await getLocal(key); m[host] = value; await chrome.storage.local.set({ [key]: m }); } catch {}
  }

  function actionText(d) {
    if (!d.offer) return "";
    if (d.offer.via === "revolut_pay") return "Paie avec le bouton <b>Revolut Pay</b> pour obtenir le bonus.";
    if (d.offer.issuer === "amex") return "Inscris ta carte à l'offre dans l'appli <b>Amex</b> avant de payer.";
    if (d.offer.via === "app") return "Active l'offre dans <b>Revolut › RevPoints › Magasins</b>, puis ouvre le site depuis l'appli avant de payer.";
    return "Vérifie dans l'appli si le bonus demande de passer par elle.";
  }

  function render(d, mode) {
    const off = d.offer;
    const accent = off ? COLORS.offer : COLORS[d.issuer] || COLORS.revolut;
    const chip = off ? esc(off.label) : (d.issuer === "amex" ? "AMX" : "REV");
    const title = off
      ? (d.isCheckout ? "Avant de payer : offre active ici" : `Offre ${off.issuer === "amex" ? "Amex" : "RevPoints"} sur ce site`)
      : "La bonne carte pour ce site";
    const until = off && off.endDate ? ` · jusqu'au ${esc(new Date(off.endDate).toLocaleDateString("fr-FR"))}` : "";
    return `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
        .wrap { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
        .card { width: 320px; background: #fff; color: #111418; border-radius: 16px; overflow: hidden;
                box-shadow: 0 12px 40px rgba(0,0,0,.22), 0 0 0 1px rgba(0,0,0,.04); transform-origin: bottom right;
                animation: in .45s cubic-bezier(.2,1.3,.4,1) both; }
        .card.shake { animation: in .45s cubic-bezier(.2,1.3,.4,1) both, shake .5s .5s ease both; }
        .top { display: flex; align-items: center; gap: 12px; padding: 14px 14px 10px; background: linear-gradient(135deg, ${accent}, ${accent}dd); color: #fff; }
        .chip { position: relative; flex: none; min-width: 54px; height: 54px; padding: 0 8px; border-radius: 14px; background: rgba(255,255,255,.18);
                display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 19px; overflow: hidden; }
        .chip::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.55) 50%, transparent 70%);
                       transform: translateX(-120%); animation: shine 2.4s .6s ease-in-out 2; }
        .kicker { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; opacity: .85; }
        .title { font-size: 15px; font-weight: 700; line-height: 1.25; }
        .body { padding: 10px 14px 12px; font-size: 13px; line-height: 1.45; }
        .miles { font-size: 14px; } .miles b { font-size: 16px; }
        .act { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: #ECFDF5; color: #065F46; }
        .warn { margin-top: 8px; color: #B45309; font-size: 12px; }
        .meta { margin-top: 6px; color: #6B7280; font-size: 11px; }
        .btns { display: flex; gap: 8px; padding: 0 14px 14px; }
        button { all: unset; cursor: pointer; font-size: 12px; font-weight: 600; padding: 7px 12px; border-radius: 9px; }
        .ok { background: #111418; color: #fff; } .ghost { color: #6B7280; }
        button:focus-visible, .bubble:focus-visible { outline: 2px solid ${accent}; outline-offset: 2px; }
        .bubble { all: unset; cursor: pointer; position: relative; width: 56px; height: 56px; border-radius: 50%; background: ${accent}; color: #fff;
                  display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px;
                  box-shadow: 0 8px 24px rgba(0,0,0,.25); animation: pop .35s cubic-bezier(.2,1.5,.4,1) both; }
        .bubble::before, .bubble::after { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 2px solid ${accent}; animation: ring 1.8s ease-out 3; }
        .bubble::after { animation-delay: .6s; }
        .bubble small { position: absolute; top: -4px; right: -4px; width: 18px; height: 18px; border-radius: 50%; background: #F59E0B; border: 2px solid #fff; }
        @keyframes in { from { opacity: 0; transform: translateY(24px) scale(.92); } to { opacity: 1; transform: none; } }
        @keyframes pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
        @keyframes ring { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(1.8); } }
        @keyframes shine { to { transform: translateX(120%); } }
        @keyframes shake { 0%,100% { transform: none; } 20% { transform: rotate(-2deg); } 40% { transform: rotate(2deg); } 60% { transform: rotate(-1deg); } 80% { transform: rotate(1deg); } }
        @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
      </style>
      <div class="wrap" role="${mode === "card" ? "dialog" : "status"}" aria-label="MilesMax">
        ${mode === "card" ? `
        <div class="card ${d.isCheckout && off ? "shake" : ""}">
          <div class="top">
            <div class="chip">${chip}</div>
            <div><div class="kicker">MilesMax</div><div class="title">${title}</div></div>
          </div>
          <div class="body">
            <div class="miles">Paie avec ta <b>${esc(d.name)}</b> : <b>≈ ${Number(d.miles).toLocaleString("fr-FR")} miles</b> pour 100 €</div>
            ${off ? `<div class="act">${actionText(d)}</div>` : ""}
            ${d.feeWarning ? `<div class="warn">${esc(d.feeWarning)}</div>` : ""}
            ${off ? `<div class="meta">${esc(off.merchant || hostKey)}${until} · vérifie le taux dans ton appli</div>` : ""}
          </div>
          <div class="btns"><button class="ok" data-a="collapse">Compris</button><button class="ghost" data-a="hide">Masquer sur ce site</button></div>
        </div>` : `
        <button class="bubble" data-a="expand" aria-label="MilesMax : ${off ? "offre " + chip + " sur ce site" : "carte conseillée"}" title="MilesMax">${chip}${off ? "<small></small>" : ""}</button>`}
      </div>`;
  }

  function mount(d, mode) {
    if (!ui) {
      const host = document.createElement("milesmax-notice");
      const root = host.attachShadow({ mode: "closed" });
      document.documentElement.appendChild(host);
      ui = { host, root, mode: null, timer: null };
      root.addEventListener("click", (e) => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "collapse") show(lastData, "bubble");
        else if (a === "expand") show(lastData, "card", true);
        else if (a === "hide") { setLocal("noticeHidden", hostKey, Date.now() + HIDE_MS); unmount(); }
      });
    }
    ui.mode = mode;
    ui.root.innerHTML = render(d, mode);
  }
  function unmount() { if (ui) { clearTimeout(ui.timer); ui.host.remove(); ui = null; } }

  function show(d, mode, manual = false) {
    mount(d, mode);
    clearTimeout(ui.timer);
    if (mode === "card") {
      setLocal("noticeSeen", hostKey, Date.now());
      // la carte se réduit seule en bulle, sauf si l'utilisateur l'a ouverte lui-même ou s'il est au paiement
      if (!manual && !d.isCheckout) ui.timer = setTimeout(() => ui && show(lastData, "bubble"), 9000);
    }
  }

  async function onResult(res) {
    if (!res || !res.notice) { if (ui && !res?.keep) unmount(); return; }
    const d = res.notice;
    const hidden = (await getLocal("noticeHidden"))[hostKey];
    if (hidden && hidden > Date.now()) return;
    const prev = lastData;
    lastData = d;
    if (!d.offer && !d.isCheckout) { unmount(); return; }      // rien d'intéressant à signaler
    const seen = (await getLocal("noticeSeen"))[hostKey];
    const recentlySeen = seen && Date.now() - seen < SEEN_MS;
    const arrivedAtCheckout = d.isCheckout && !(prev && prev.isCheckout);
    if (!ui) show(d, recentlySeen && !d.isCheckout ? "bubble" : "card");
    else if (arrivedAtCheckout && d.offer) show(d, "card");        // rappel au moment de payer
    else mount(d, ui.mode);                                         // mise à jour sans animation forcée
  }

  let lastKey = "";
  function scan() {
    const signals = { currency: detectCurrency(), amexSeen: detectAmex(), isCheckout: detectCheckout(), revolutPay: detectRevolutPay(), url: location.pathname };
    const key = JSON.stringify(signals);
    if (key === lastKey) return;
    lastKey = key;
    chrome.runtime.sendMessage({ type: "signals", signals }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      onResult(res);
    });
  }

  scan();
  // Les sites modernes changent de page sans recharger (navigation interne) et chargent
  // leurs logos de cartes en différé : on relit la page au plus toutes les 1,5 s.
  let timer = null, lastUrl = location.href;
  const obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (location.href !== lastUrl) { lastUrl = location.href; lastKey = ""; }
      scan();
      // Certains sites (React, Next.js) retirent les éléments ajoutés à la page : on remet la bulle.
      if (ui && !ui.host.isConnected) document.documentElement.appendChild(ui.host);
    }, 1500);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
