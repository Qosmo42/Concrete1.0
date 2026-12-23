window.__ModuleLoader__.load({
  id: "dsh-placas-preco",
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
    (function (module, exports, require) {
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/entry.js
var entry_exports = {};
__export(entry_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(entry_exports);

// src/client/constants.js
var NS = "placas-preco";
var PANEL_ID = "placas-preco";
var PACKAGE_NAME = "dsh-placas-preco";
var REDIRECT_URI = "https://github.com/markus-aiassistant-gustassou/dsh-placas-preco";

// src/client/i18n.js
var translate = (key) => key;
function setTranslate(fn) {
  translate = fn;
}
function t(key) {
  return translate(key);
}

// src/client/locales.js
var pt = {
  panel: "Pre\xE7os de placas",
  title: "Pre\xE7os de placas",
  subtitle: "Placas LGA 1700 com 4 slots DDR4: menor pre\xE7o por loja, pre\xE7o alvo e hist\xF3rico.",
  refresh: "Atualizar pre\xE7os",
  refreshing: "Atualizando\u2026",
  collectingHint: "Coletando pre\xE7os. Lojas que precisam do navegador demoram mais.",
  loading: "Carregando\u2026",
  loadError: "N\xE3o foi poss\xEDvel carregar o painel.",
  retry: "Tentar de novo",
  searchPlaceholder: "Buscar placa pelo nome",
  pixPrice: "Pre\xE7o no Pix",
  cardPrice: "Pre\xE7o no cart\xE3o",
  lowestSeen: "Menor pre\xE7o j\xE1 visto",
  lastRun: "\xDAltima coleta",
  noOffer: "Sem oferta na \xFAltima coleta",
  noRunYet: "Nenhuma coleta ainda. Aperte atualizar para buscar os pre\xE7os.",
  viewOffer: "Ver oferta",
  viaBrowser: "via navegador",
  viaDirect: "leitura direta",
  viaApi: "via API",
  targetLabel: "Pre\xE7o alvo (R$)",
  targetPlaceholder: "ex.: 900,00",
  save: "Salvar",
  clearTarget: "Limpar",
  targetSaved: "Pre\xE7o alvo salvo.",
  targetCleared: "Pre\xE7o alvo limpo.",
  belowTarget: "Abaixo do alvo",
  showOffers: "Todas as ofertas",
  hideOffers: "Esconder ofertas",
  allOffers: "Todas as ofertas da placa",
  bestOffer: "menor pre\xE7o",
  historyTitle: "Hist\xF3rico do menor pre\xE7o",
  historyLowest: "Menor no per\xEDodo",
  variationLabel: "Varia\xE7\xE3o desde o dia anterior",
  noVariation: "sem varia\xE7\xE3o desde o dia anterior",
  refreshBoard: "Atualizar placa",
  boardRefreshed: "Placa atualizada.",
  lastGoodAt: "\xFAltimo pre\xE7o bom",
  storeStates: "Estado das lojas",
  statusOk: "Pre\xE7os coletados",
  statusBlocked: "Bloqueada",
  statusError: "Erro",
  statusEmpty: "Sem oferta",
  blockedApiV2: "Conecte seu aplicativo de desenvolvedor na engrenagem de configura\xE7\xF5es para liberar esta loja.",
  openSettings: "Abrir configura\xE7\xF5es do plugin",
  settingsUnavailable: "As configura\xE7\xF5es do plugin n\xE3o est\xE3o dispon\xEDveis agora.",
  settingsTitle: "Configura\xE7\xF5es de pre\xE7os de placas",
  settingsSubtitle: "Tempos limite, caminho do navegador e lojas ativas da coleta.",
  settingsCategories: "Categorias de configura\xE7\xE3o",
  tabColeta: "Coleta",
  tabOpcoes: "Op\xE7\xF5es",
  tabLojas: "Lojas",
  tabMercadoLivre: "Mercado Livre",
  optionsReading: "Leitura de p\xE1ginas",
  timeoutDirect: "Tempo limite da leitura direta (segundos)",
  timeoutBrowser: "Tempo limite da leitura pelo navegador (segundos)",
  concurrency: "Leituras simult\xE2neas",
  concurrencyHint: "Quantas lojas a leitura direta consulta ao mesmo tempo. De 1 a 8.",
  chromiumPath: "Caminho do Chromium",
  chromiumHint: "Deixe vazio para usar o Chromium encontrado no cache do Playwright.",
  allowBrowser: "Permitir fallback pelo navegador",
  allowBrowserHint: "Quando a loja bloquear a leitura direta, abrir a p\xE1gina no Chromium.",
  activeStores: "Lojas ativas",
  searchStores: "Buscar loja",
  noStoresMatch: "Nenhuma loja com esse nome",
  clearStores: "Limpar sele\xE7\xE3o",
  storesSelected: "{count} selecionadas",
  allStores: "Todas as lojas",
  saveSettings: "Salvar configura\xE7\xF5es",
  settingsSaved: "Configura\xE7\xF5es salvas.",
  invalidTarget: "Digite um valor como 900,00 ou 900.00, ou limpe o campo.",
  mlTitle: "Mercado Livre pela API oficial",
  mlIntro: "Opcional. Sem isto, o Mercado Livre fica bloqueado. Nunca digite sua senha do Mercado Livre aqui.",
  mlRedirectLabel: "URL de retorno do aplicativo (cole exatamente isto no portal do desenvolvedor)",
  mlClientId: "C\xF3digo do aplicativo (Client ID)",
  mlClientSecret: "Segredo do aplicativo (Client Secret)",
  mlSaveApp: "Salvar credenciais do aplicativo",
  mlAuthorize: "Autorizar no Mercado Livre",
  mlCodeLabel: "C\xF3digo de autoriza\xE7\xE3o",
  mlCodePlaceholder: "Cole aqui o c\xF3digo que veio no endere\xE7o ap\xF3s autorizar",
  mlExchange: "Trocar c\xF3digo por token",
  mlConnected: "Mercado Livre conectado",
  mlNotConnected: "Mercado Livre ainda n\xE3o conectado",
  mlHowCode: "Depois de autorizar, a p\xE1gina do reposit\xF3rio abre com o c\xF3digo na barra de endere\xE7os. Copie o valor de code= e cole no campo acima. O c\xF3digo vale por poucos minutos e uma vez s\xF3.",
  mlSecretsNote: "C\xF3digo e segredo ficam no cofre de credenciais do DSH. Eles nunca voltam para esta tela.",
  mlSavedApp: "Credenciais do aplicativo salvas."
};

// src/client/panel.js
var import_react2 = __toESM(require("react"), 1);
var import_client2 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/api.js
function endpoint(path) {
  return new URL(`placas-preco${path}`, document.baseURI).toString();
}
async function api(path, options = {}) {
  const init = {
    method: options.method ?? "GET",
    headers: { accept: "application/json" },
    credentials: "same-origin"
  };
  if (options.body !== void 0) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(endpoint(path), init);
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = void 0;
  }
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `HTTP ${response.status}`);
  }
  return payload;
}
function formatBRL(cents) {
  if (cents === null || cents === void 0) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}
function centsToInput(cents) {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}
function formatCollectedAt(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}
function inputToCents(value) {
  const clean = String(value).replace(/R\$\s?/g, "").replace(/ /g, " ").trim();
  if (clean === "") return null;
  const match = clean.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/);
  if (match) {
    const reais = Number(match[1].replace(/\./g, ""));
    const cents = Number((match[2] ?? "00").padEnd(2, "0"));
    return reais * 100 + cents;
  }
  const dotDecimal = clean.match(/^(\d+)\.(\d{1,2})$/);
  if (dotDecimal) {
    return Number(dotDecimal[1]) * 100 + Number(dotDecimal[2].padEnd(2, "0"));
  }
  return void 0;
}
function effectivePrice(offer) {
  if (!offer || typeof offer !== "object") return null;
  if (Number.isFinite(offer.pixCentavos)) return offer.pixCentavos;
  if (Number.isFinite(offer.cardCentavos)) return offer.cardCentavos;
  return null;
}
function offersForBoard(offers, boardId) {
  if (!Array.isArray(offers)) return [];
  return offers.filter((offer) => offer && offer.boardId === boardId).sort((a, b) => {
    const priceA = effectivePrice(a);
    const priceB = effectivePrice(b);
    if (priceA !== null && priceB !== null) return priceA - priceB;
    if (priceA !== null) return -1;
    if (priceB !== null) return 1;
    return 0;
  });
}
function dailyLowestSeries(history, boardId, days = 30) {
  if (!Array.isArray(history)) return [];
  const limit = Number.isFinite(days) && days > 0 ? Math.floor(days) : 30;
  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const byDay = /* @__PURE__ */ new Map();
  for (const item of history) {
    if (!item || item.boardId !== boardId) continue;
    if (!Number.isFinite(item.pixCentavos) || item.pixCentavos <= 0) continue;
    const date = new Date(item.at);
    if (Number.isNaN(date.getTime())) continue;
    const day = dayFormat.format(date);
    const current = byDay.get(day);
    if (current === void 0 || item.pixCentavos < current) byDay.set(day, item.pixCentavos);
  }
  const entries = [...byDay.entries()].sort(([dayA], [dayB]) => dayA < dayB ? -1 : dayA > dayB ? 1 : 0).slice(-limit);
  return entries.map(([day, cents], index) => {
    if (index === 0) return { day, cents, deltaCents: null, deltaPercent: null };
    const previous = entries[index - 1][1];
    return {
      day,
      cents,
      deltaCents: cents - previous,
      deltaPercent: (cents - previous) / previous * 100
    };
  });
}
function inputValue(event) {
  if (typeof event === "string") return event;
  return event?.target?.value ?? "";
}

// src/client/board-card.js
var import_react = __toESM(require("react"), 1);
var import_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
var h = import_react.default.createElement;
function formatSeriesDay(day) {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(2, 4)}`;
}
function formatPercent(value) {
  const text = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  return `${text}%`;
}
function sparklinePoints(series) {
  const values = series.map((point) => point.cents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return series.map((point, index) => {
    const x = series.length > 1 ? index / (series.length - 1) * 100 : 50;
    const y = max === min ? 16 : 28 - (point.cents - min) / (max - min) * 24;
    return `${Number(x.toFixed(1))},${Number(y.toFixed(1))}`;
  }).join(" ");
}
function BoardCard(board, summary, actions) {
  const { best, target, draft, msg, storesById, boardOffers = [], series = [], expanded = false } = summary;
  const bestStore = best ? storesById.get(best.storeId) : void 0;
  const bestPrice = best ? best.pixCentavos ?? best.cardCentavos : null;
  const below = target !== null && bestPrice !== null && bestPrice < target;
  const children = [
    h(
      "div",
      { key: "head", style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" } },
      h("span", { style: { fontWeight: 600, fontSize: 15 } }, board.nome),
      below ? h("span", { style: { color: "var(--dsw-alias-state-business-primary)", fontWeight: 700, fontSize: 12 } }, t("belowTarget")) : null
    ),
    h("div", { key: "make", style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, marginTop: 2 } }, board.fabricante)
  ];
  if (best) {
    children.push(
      h(
        "div",
        { key: "price", style: { marginTop: 8 } },
        h(
          "span",
          { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, marginRight: 8 } },
          best.pixCentavos !== null && best.pixCentavos !== void 0 ? t("pixPrice") : t("cardPrice")
        ),
        h("span", { style: { fontSize: 20, fontWeight: 700 } }, formatBRL(bestPrice))
      )
    );
    if (best.pixCentavos !== null && best.pixCentavos !== void 0 && best.cardCentavos !== null && best.cardCentavos !== void 0 && best.cardCentavos !== best.pixCentavos) {
      children.push(h("div", { key: "card", style: { fontSize: 13, color: "var(--dsw-alias-label-secondary)" } }, `${t("cardPrice")}: ${formatBRL(best.cardCentavos)}`));
    }
    const storeLine = [
      bestStore ? bestStore.nome : best.storeId,
      best.sellerName && best.sellerName !== (bestStore ? bestStore.nome : "") ? best.sellerName : "",
      best.via === "browser" ? t("viaBrowser") : best.via === "api" ? t("viaApi") : t("viaDirect")
    ].filter(Boolean).join(" \xB7 ");
    children.push(h("div", { key: "store", style: { fontSize: 13, marginTop: 4 } }, storeLine));
    if (best.url) {
      children.push(h("a", { key: "link", href: best.url, target: "_blank", rel: "noreferrer", style: { fontSize: 13 } }, t("viewOffer")));
    }
  } else {
    children.push(h("div", { key: "empty", style: { marginTop: 8, color: "var(--dsw-alias-label-secondary)", fontSize: 13 } }, t("noOffer")));
  }
  if (summary.lowestSeen !== null) {
    children.push(h("div", { key: "lowest", style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", marginTop: 6 } }, `${t("lowestSeen")}: ${formatBRL(summary.lowestSeen)}`));
  }
  const offersRegionId = `placas-offers-${board.id}`;
  if (boardOffers.length > 0) {
    children.push(
      h(
        "div",
        { key: "offersToggle", style: { display: "flex", alignItems: "center", gap: 8, marginTop: 10 } },
        h(import_client.Button, {
          variant: "ghost",
          "aria-expanded": expanded,
          "aria-controls": offersRegionId,
          onClick: () => actions.onToggleOffer(board.id)
        }, expanded ? t("hideOffers") : t("showOffers")),
        h("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, String(boardOffers.length))
      )
    );
    if (expanded) {
      const rows = boardOffers.map((offer, index) => {
        const store = storesById.get(offer.storeId);
        const price = offer.pixCentavos ?? offer.cardCentavos;
        const storeLabel = [
          store ? store.nome : offer.storeId,
          offer.sellerName && offer.sellerName !== (store ? store.nome : "") ? offer.sellerName : "",
          offer.via === "browser" ? t("viaBrowser") : offer.via === "api" ? t("viaApi") : t("viaDirect")
        ].filter(Boolean).join(" \xB7 ");
        const dateLabel = formatCollectedAt(offer.collectedAt);
        return h(
          "div",
          {
            key: `${offer.storeId}-${index}`,
            style: {
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
              padding: "6px 0",
              borderTop: index > 0 ? "1px solid var(--dsw-alias-border-l1)" : void 0
            }
          },
          h(
            "div",
            null,
            h("div", { style: { fontSize: 13 } }, storeLabel),
            dateLabel ? h("div", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, dateLabel) : null
          ),
          h(
            "div",
            { style: { textAlign: "right" } },
            h(
              "div",
              { style: { fontSize: 13 } },
              h(
                "span",
                { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, marginRight: 6 } },
                offer.pixCentavos !== null && offer.pixCentavos !== void 0 ? t("pixPrice") : t("cardPrice")
              ),
              h("strong", { style: { fontWeight: 700 } }, formatBRL(price)),
              index === 0 ? h("span", { style: { color: "var(--dsw-alias-state-business-primary)", fontWeight: 700, fontSize: 12, marginLeft: 6 } }, t("bestOffer")) : null
            ),
            offer.url ? h("a", { href: offer.url, target: "_blank", rel: "noreferrer", style: { fontSize: 12 } }, t("viewOffer")) : null
          )
        );
      });
      children.push(h("section", { key: "offersRegion", id: offersRegionId, "aria-label": t("allOffers"), style: { marginTop: 4 } }, rows));
    }
  }
  if (series.length >= 2) {
    const lowestPoint = series.reduce((acc, point) => point.cents < acc.cents ? point : acc, series[0]);
    const last = series[series.length - 1];
    const variation = last.deltaCents === null || last.deltaCents === 0 ? t("noVariation") : `${t("variationLabel")}: ${last.deltaCents > 0 ? "+" : "-"}${formatBRL(Math.abs(last.deltaCents))} (${formatPercent(Math.abs(last.deltaPercent ?? 0))})`;
    children.push(
      h(
        "div",
        { key: "history", style: { marginTop: 10 } },
        h("div", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, t("historyTitle")),
        h("svg", {
          viewBox: "0 0 100 32",
          preserveAspectRatio: "none",
          "aria-hidden": true,
          style: { display: "block", width: "100%", height: 48, marginTop: 6 }
        }, h("polyline", {
          points: sparklinePoints(series),
          fill: "none",
          stroke: "var(--dsw-alias-state-business-primary)",
          strokeWidth: 1.5
        })),
        h(
          "div",
          { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", marginTop: 4 } },
          `${t("historyLowest")}: ${formatBRL(lowestPoint.cents)} (${formatSeriesDay(lowestPoint.day)}) \xB7 ${variation}`
        )
      )
    );
  }
  children.push(
    h(
      "div",
      { key: "target", style: { display: "flex", gap: 8, alignItems: "end", marginTop: 10, flexWrap: "wrap" } },
      h(
        "label",
        { style: { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
        t("targetLabel"),
        h(import_client.Input, {
          value: draft,
          placeholder: t("targetPlaceholder"),
          onChange: (event) => actions.onDraft(board.id, typeof event === "string" ? event : event?.target?.value ?? ""),
          onKeyDown: (event) => {
            if (event?.key === "Enter") {
              event.preventDefault?.();
              actions.onSave(board.id);
            }
          }
        })
      ),
      h(import_client.Button, { onClick: () => actions.onSave(board.id), disabled: actions.saving }, t("save")),
      target !== null ? h(import_client.Button, { variant: "ghost", onClick: () => actions.onClear(board.id), disabled: actions.saving }, t("clearTarget")) : null,
      h(import_client.Button, { variant: "ghost", onClick: () => actions.onRefreshBoard(board.id), disabled: actions.boardBusy }, t("refreshBoard"))
    )
  );
  if (msg?.text) {
    children.push(h("div", { key: "msg", style: { fontSize: 12, marginTop: 6, color: msg.ok ? "var(--dsw-alias-state-business-primary)" : "var(--dsw-alias-state-error-primary)" } }, msg.text));
  }
  return h("section", {
    key: board.id,
    style: {
      border: "1px solid var(--dsw-alias-border-l1)",
      borderRadius: 12,
      padding: 14,
      background: "var(--dsw-alias-bg-layer-1)",
      marginBottom: 10
    }
  }, children);
}

// src/client/panel.js
var h2 = import_react2.default.createElement;
var { useCallback, useEffect, useMemo, useState } = import_react2.default;
var RefreshIcon = import_client2.IconRefreshOutlineRegular || import_client2.IconSettingsOutlineRegular;
function PanelIcon() {
  return h2(
    "svg",
    { viewBox: "0 0 64 64", width: 22, height: 22, "aria-hidden": true, style: { display: "block" } },
    h2("rect", { x: 6, y: 10, width: 52, height: 44, rx: 4, fill: "none", stroke: "currentColor", strokeWidth: 3 }),
    h2("rect", { x: 14, y: 18, width: 18, height: 12, fill: "none", stroke: "currentColor", strokeWidth: 3 }),
    h2("path", { d: "M40 18h10M14 42h36M14 48h24", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round" })
  );
}
function openSettings(ctx) {
  try {
    const navigation = ctx && typeof ctx.get === "function" ? ctx.get("pluginNavigation") : void 0;
    if (!navigation || typeof navigation.openBundle !== "function") return false;
    if (navigation.openBundle(PACKAGE_NAME) === false) return false;
    const started = Date.now();
    const step = () => {
      const root = document.querySelector("[data-plugin-settings]");
      if (root) {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (Date.now() - started < 3e3) setTimeout(step, 150);
    };
    setTimeout(step, 200);
    return true;
  } catch {
    return false;
  }
}
function Panel(props) {
  const appCtx = props?.appCtx;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [refreshingBoardId, setRefreshingBoardId] = useState(null);
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState({});
  const [messages, setMessages] = useState({});
  const [expanded, setExpanded] = useState({});
  const [settingsMsg, setSettingsMsg] = useState("");
  const load = useCallback(async () => {
    try {
      const state = await api("/state");
      setData(state);
      setError("");
      setDrafts((current) => {
        const next = { ...current };
        for (const board of state.boards ?? []) {
          if (next[board.id] === void 0) {
            const target = state.targets?.[board.id];
            next[board.id] = target ? centsToInput(target) : "";
          }
        }
        return next;
      });
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      await api("/refresh", { method: "POST", body: {} });
      await load();
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    } finally {
      setBusy(false);
    }
  }, [load]);
  const refreshBoard = useCallback(async (boardId) => {
    setRefreshingBoardId(boardId);
    try {
      await api("/refresh-board", { method: "POST", body: { boardId } });
      await load();
      setMessages((current) => ({ ...current, [boardId]: { text: t("boardRefreshed"), ok: true } }));
    } catch (caught) {
      setMessages((current) => ({ ...current, [boardId]: { text: caught?.message ?? t("loadError"), ok: false } }));
    } finally {
      setRefreshingBoardId(null);
    }
  }, [load]);
  const saveTarget = useCallback(async (boardId, clear) => {
    const cents = clear ? null : inputToCents(drafts[boardId] ?? "");
    if (cents === void 0) {
      setMessages((current) => ({ ...current, [boardId]: { text: t("invalidTarget"), ok: false } }));
      return;
    }
    setSavingTarget(true);
    try {
      await api("/target", { method: "POST", body: { boardId, centavos: cents } });
      setMessages((current) => ({
        ...current,
        [boardId]: { text: cents === null ? t("targetCleared") : t("targetSaved"), ok: true }
      }));
      setDrafts((current) => ({ ...current, [boardId]: cents === null ? "" : centsToInput(cents) }));
      await load();
    } catch (caught) {
      setMessages((current) => ({ ...current, [boardId]: { text: caught?.message ?? t("loadError"), ok: false } }));
    } finally {
      setSavingTarget(false);
    }
  }, [drafts, load]);
  const summaries = useMemo(() => {
    if (!data) return [];
    const storesById = new Map((data.stores ?? []).map((store) => [store.id, store]));
    const byBoard = /* @__PURE__ */ new Map();
    for (const offer of data.offers ?? []) {
      const current = byBoard.get(offer.boardId);
      const price = offer.pixCentavos ?? offer.cardCentavos;
      const currentPrice = current ? current.pixCentavos ?? current.cardCentavos : null;
      if (!current || price !== null && currentPrice !== null && price < currentPrice) {
        byBoard.set(offer.boardId, offer);
      }
    }
    const lowestByBoard = /* @__PURE__ */ new Map();
    for (const item of data.history ?? []) {
      const current = lowestByBoard.get(item.boardId);
      if (current === void 0 || item.pixCentavos < current) lowestByBoard.set(item.boardId, item.pixCentavos);
    }
    const needle = query.trim().toLowerCase();
    return (data.boards ?? []).filter((board) => needle === "" || board.nome.toLowerCase().includes(needle)).map((board) => {
      const best = byBoard.get(board.id) ?? null;
      return {
        board,
        best,
        target: data.targets?.[board.id] ?? null,
        draft: drafts[board.id] ?? "",
        msg: messages[board.id] ?? null,
        lowestSeen: lowestByBoard.get(board.id) ?? null,
        boardOffers: offersForBoard(data.offers ?? [], board.id),
        series: dailyLowestSeries(data.history ?? [], board.id, 30),
        expanded: Boolean(expanded[board.id]),
        storesById,
        price: best ? best.pixCentavos ?? best.cardCentavos : null
      };
    }).sort((a, b) => {
      if (a.price !== null && b.price !== null) return a.price - b.price;
      if (a.price !== null) return -1;
      if (b.price !== null) return 1;
      return a.board.nome.localeCompare(b.board.nome);
    });
  }, [data, drafts, messages, expanded, query]);
  const headerActions = h2(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 8, flexShrink: 0 } },
    h2(
      import_client2.Tooltip,
      { label: busy ? t("refreshing") : t("refresh"), side: "bottom" },
      h2(import_client2.Button, {
        variant: "ghost",
        "aria-label": busy ? t("refreshing") : t("refresh"),
        disabled: busy,
        icon: h2(RefreshIcon, { size: 18 }),
        onClick: () => void refresh()
      })
    ),
    h2(
      import_client2.Tooltip,
      { label: t("openSettings"), side: "bottom" },
      h2(import_client2.Button, {
        variant: "ghost",
        "aria-label": t("openSettings"),
        "data-plugin-settings-shortcut": true,
        icon: h2(import_client2.IconSettingsOutlineRegular, { size: 18 }),
        onClick: () => {
          if (!openSettings(appCtx)) setSettingsMsg(t("settingsUnavailable"));
        }
      })
    )
  );
  const children = [
    h2(
      "div",
      { key: "header", style: { display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" } },
      h2(
        "div",
        null,
        h2("h1", { style: { fontSize: 18, margin: "0 0 4px" } }, t("title")),
        h2("p", { style: { margin: 0, color: "var(--dsw-alias-label-secondary)", fontSize: 13 } }, t("subtitle"))
      ),
      headerActions
    )
  ];
  if (settingsMsg) {
    children.push(h2("p", { key: "settingsmsg", role: "status", style: { color: "var(--dsw-alias-state-error-primary)", fontSize: 13 } }, settingsMsg));
  }
  if (busy) {
    children.push(h2("p", { key: "busy", role: "status", style: { fontSize: 13 } }, t("collectingHint")));
  }
  if (error) {
    children.push(
      h2(
        "div",
        { key: "error", role: "alert", style: { marginTop: 10 } },
        h2("span", { style: { color: "var(--dsw-alias-state-error-primary)", fontSize: 13 } }, `${t("loadError")} ${error}`),
        h2(import_client2.Button, { variant: "ghost", onClick: () => void load(), style: { marginLeft: 8 } }, t("retry"))
      )
    );
  }
  if (!data && !error) {
    children.push(h2("p", { key: "loading", style: { marginTop: 16 } }, t("loading")));
  }
  if (data) {
    children.push(
      h2(
        "div",
        { key: "search", style: { marginTop: 14, marginBottom: 12 } },
        h2(import_client2.Input, {
          value: query,
          placeholder: t("searchPlaceholder"),
          "aria-label": t("searchPlaceholder"),
          onChange: (event) => setQuery(inputValue(event))
        })
      )
    );
    if ((data.offers ?? []).length === 0 && Object.keys(data.storeStatus ?? {}).length === 0) {
      children.push(h2("p", { key: "norun", style: { fontSize: 13 } }, t("noRunYet")));
    }
    for (const summary of summaries) {
      children.push(BoardCard(summary.board, summary, {
        saving: savingTarget,
        boardBusy: busy || refreshingBoardId !== null,
        onRefreshBoard: (boardId) => void refreshBoard(boardId),
        onToggleOffer: (boardId) => setExpanded((current) => ({ ...current, [boardId]: !current[boardId] })),
        onDraft: (boardId, value) => setDrafts((current) => ({ ...current, [boardId]: value })),
        onSave: (boardId) => void saveTarget(boardId, false),
        onClear: (boardId) => void saveTarget(boardId, true)
      }));
    }
    const lastGoodByStore = /* @__PURE__ */ new Map();
    for (const item of data.history ?? []) {
      const current = lastGoodByStore.get(item.storeId);
      if (!current || String(item.at) > current) lastGoodByStore.set(item.storeId, item.at);
    }
    const storeRows = (data.stores ?? []).map((store) => {
      const status = data.storeStatus?.[store.id];
      const label = store.id === "mercadolivre" && status?.status === "blocked" ? `${store.nome}: ${t("statusBlocked")}. ${t("blockedApiV2")}` : `${store.nome}: ${status?.status === "ok" ? `${t("statusOk")} (${status.via === "api" ? t("viaApi") : status.via === "browser" ? t("viaBrowser") : t("viaDirect")})` : status?.status === "blocked" ? t("statusBlocked") : status?.status === "error" ? `${t("statusError")}${status.reason ? ` (${status.reason})` : ""}${lastGoodByStore.get(store.id) ? ` \xB7 ${t("lastGoodAt")} ${formatCollectedAt(lastGoodByStore.get(store.id))}` : ""}` : status?.status === "empty" ? t("statusEmpty") : t("noRunYet")}`;
      return h2("div", { key: store.id, style: { fontSize: 13, padding: "3px 0" } }, label);
    });
    children.push(
      h2(
        "section",
        { key: "stores", style: { marginTop: 16 } },
        h2("h2", { style: { fontSize: 14, margin: "0 0 6px" } }, t("storeStates")),
        storeRows
      )
    );
  }
  return h2("main", {
    style: {
      padding: 16,
      color: "var(--dsw-alias-label-primary)",
      background: "var(--dsw-alias-bg-base)",
      height: "100%",
      maxHeight: "100%",
      overflowY: "auto",
      boxSizing: "border-box"
    }
  }, children);
}

// src/client/settings.js
var import_react3 = __toESM(require("react"), 1);
var import_client3 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/searchable-multi-select.js
function filterOptions(options, query) {
  const needle = normalize(query);
  if (needle === "") return options;
  return options.filter((option) => normalize(option.label).includes(needle));
}
function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}
function createSearchableMultiSelect({ React: React5, Input: Input4, Checkbox: Checkbox2, Button: Button4 }) {
  const h5 = React5.createElement;
  function SearchableMultiSelect2({
    label,
    values,
    options,
    onChange,
    summary,
    placeholder,
    searchLabel,
    emptyMessage,
    clearLabel,
    disabled = false
  }) {
    const [open, setOpen] = React5.useState(false);
    const [query, setQuery] = React5.useState("");
    const rootRef = React5.useRef(null);
    const inputRef = React5.useRef(null);
    const selectedSet = new Set(values);
    const selectedOptions = options.filter((option) => selectedSet.has(option.value));
    const visible = filterOptions(options, query);
    function close() {
      setOpen(false);
      setQuery("");
    }
    React5.useEffect(() => {
      if (!open) return void 0;
      function onPointerDown(event) {
        if (rootRef.current !== null && event.target instanceof Node && !rootRef.current.contains(event.target)) {
          close();
        }
      }
      function onKeyDown(event) {
        if (event.key === "Escape") close();
      }
      document.addEventListener("pointerdown", onPointerDown);
      document.addEventListener("keydown", onKeyDown);
      inputRef.current?.focus();
      return () => {
        document.removeEventListener("pointerdown", onPointerDown);
        document.removeEventListener("keydown", onKeyDown);
      };
    }, [open]);
    function toggle(optionValue) {
      const next = selectedSet.has(optionValue) ? values.filter((item) => item !== optionValue) : [...values, optionValue];
      onChange(next);
    }
    const trigger = h5(
      Button4,
      {
        "aria-label": label,
        "aria-haspopup": "true",
        "aria-expanded": open,
        disabled,
        onClick: () => {
          if (open) close();
          else setOpen(true);
        },
        style: triggerStyle
      },
      selectedOptions.length === 0 ? placeholder : summary(selectedOptions)
    );
    const panel = open ? h5(
      "div",
      { role: "group", "aria-label": label, style: panelStyle },
      h5(Input4, {
        ref: inputRef,
        value: query,
        onChange: (event) => setQuery(event.target.value),
        placeholder: searchLabel,
        "aria-label": searchLabel
      }),
      visible.length === 0 ? h5("p", { role: "status", style: emptyStyle }, emptyMessage) : h5(
        "div",
        { style: optionsStyle },
        visible.map(
          (option) => h5(Checkbox2, {
            key: String(option.value),
            label: option.label,
            checked: selectedSet.has(option.value),
            disabled: option.disabled === true,
            onChange: () => toggle(option.value)
          })
        )
      ),
      h5(
        "div",
        { style: footerStyle },
        h5(
          Button4,
          {
            variant: "ghost",
            disabled: values.length === 0,
            onClick: () => onChange([]),
            style: clearStyle
          },
          clearLabel
        )
      )
    ) : null;
    return h5(
      "div",
      {
        ref: rootRef,
        style: fieldStyle,
        "data-searchable-multi-select": true
      },
      h5("span", { style: labelStyle }, label),
      trigger,
      panel
    );
  }
  return SearchableMultiSelect2;
}
var fieldStyle = { position: "relative", display: "flex", flexDirection: "column", gap: 4 };
var labelStyle = { fontSize: 12.5, color: "var(--dsw-alias-label-secondary)" };
var triggerStyle = {
  minWidth: 160,
  width: "100%",
  minHeight: 32,
  padding: "6px 10px",
  textAlign: "left",
  color: "var(--dsw-alias-label-primary)",
  background: "var(--dsw-alias-bg-layer-1)",
  border: "1px solid var(--dsw-alias-border-l4)",
  borderRadius: "var(--dsw-radius-md)",
  cursor: "pointer"
};
var panelStyle = {
  position: "absolute",
  top: "calc(100% + 4px)",
  left: 0,
  zIndex: 100,
  display: "flex",
  flexDirection: "column",
  gap: 6,
  width: "min(360px, calc(100vw - 24px))",
  maxHeight: 320,
  overflow: "auto",
  padding: 8,
  background: "var(--dsw-alias-bg-layer-3)",
  border: "1px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-md)",
  boxShadow: "var(--dsw-elevation-prominent)"
};
var optionsStyle = { display: "flex", flexDirection: "column", gap: 6, padding: "2px 0" };
var emptyStyle = { margin: 0, padding: "8px 2px", color: "var(--dsw-alias-label-tertiary)", fontSize: 12.5 };
var footerStyle = { display: "flex", justifyContent: "flex-end", paddingTop: 2 };
var clearStyle = {
  border: 0,
  background: "transparent",
  color: "var(--dsw-alias-state-business-primary)",
  cursor: "pointer",
  fontSize: 12.5
};

// src/client/settings.js
var h3 = import_react3.default.createElement;
var { useCallback: useCallback2, useEffect: useEffect2, useState: useState2 } = import_react3.default;
var SearchableMultiSelect = createSearchableMultiSelect({ React: import_react3.default, Input: import_client3.Input, Checkbox: import_client3.Checkbox, Button: import_client3.Button });
function Field(label, hint, control) {
  return h3(
    "label",
    { style: { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, marginBottom: 14 } },
    h3("span", { style: { fontWeight: 600 } }, label),
    control,
    hint ? h3("span", { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12 } }, hint) : null
  );
}
function BundleSettings(props) {
  const [form, setForm] = useState2(null);
  const [stores, setStores] = useState2([]);
  const [checked, setChecked] = useState2({});
  const [msg, setMsg] = useState2("");
  const [error, setError] = useState2("");
  const [tab, setTab] = useState2("coleta");
  const [mlStatus, setMlStatus] = useState2(null);
  const [mlClientId, setMlClientId] = useState2("");
  const [mlClientSecret, setMlClientSecret] = useState2("");
  const [mlCode, setMlCode] = useState2("");
  const [mlMsg, setMlMsg] = useState2("");
  const load = useCallback2(async () => {
    try {
      const config = await api("/config");
      setForm({
        timeoutDirectSegundos: config.timeoutDirectSegundos ?? 15,
        timeoutBrowserSegundos: config.timeoutBrowserSegundos ?? 60,
        concorrencia: config.concorrencia ?? 3,
        chromiumPath: config.chromiumPath ?? "",
        usarNavegador: config.usarNavegador !== false
      });
      setStores(config.stores ?? []);
      const active = Array.isArray(config.lojasAtivas) && config.lojasAtivas.length > 0 ? new Set(config.lojasAtivas) : null;
      const next = {};
      for (const store of config.stores ?? []) {
        next[store.id] = active === null ? true : active.has(store.id);
      }
      setChecked(next);
      try {
        setMlStatus(await api("/mercadolivre/status"));
      } catch {
        setMlStatus(null);
      }
      setError("");
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    }
  }, []);
  useEffect2(() => {
    void load();
  }, [load]);
  const saveMlApp = useCallback2(async () => {
    try {
      await api("/mercadolivre/credentials", { method: "POST", body: { clientId: mlClientId, clientSecret: mlClientSecret } });
      setMlClientSecret("");
      setMlMsg(t("mlSavedApp"));
      setMlStatus(await api("/mercadolivre/status"));
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    }
  }, [mlClientId, mlClientSecret]);
  const exchangeMl = useCallback2(async () => {
    try {
      await api("/mercadolivre/exchange", { method: "POST", body: { code: mlCode } });
      setMlCode("");
      setMlStatus(await api("/mercadolivre/status"));
      setMlMsg(t("mlConnected"));
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    }
  }, [mlCode]);
  const mlAuthUrl = mlClientId.trim() !== "" ? `https://auth.mercadolivre.com.br/oauth?response_type=code&client_id=${encodeURIComponent(mlClientId.trim())}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` : null;
  const save = useCallback2(async () => {
    if (!form) return;
    try {
      await api("/config", {
        method: "POST",
        body: {
          timeoutDirectSegundos: Number(form.timeoutDirectSegundos),
          timeoutBrowserSegundos: Number(form.timeoutBrowserSegundos),
          concorrencia: Number(form.concorrencia),
          chromiumPath: form.chromiumPath,
          usarNavegador: form.usarNavegador === true,
          lojasAtivas: Object.keys(checked).filter((id) => checked[id])
        }
      });
      setMsg(t("settingsSaved"));
      setError("");
    } catch (caught) {
      setError(caught?.message ?? t("loadError"));
    }
  }, [checked, form]);
  const tabItems = [
    { value: "coleta", label: t("tabColeta"), id: "placas-settings-tab-coleta", panelId: "placas-settings-panel-coleta" },
    { value: "opcoes", label: t("tabOpcoes"), id: "placas-settings-tab-opcoes", panelId: "placas-settings-panel-opcoes" },
    { value: "lojas", label: t("tabLojas"), id: "placas-settings-tab-lojas", panelId: "placas-settings-panel-lojas" },
    { value: "mercadolivre", label: t("tabMercadoLivre"), id: "placas-settings-tab-mercadolivre", panelId: "placas-settings-panel-mercadolivre" }
  ];
  const activeTab = tabItems.find((item) => item.value === tab) ?? tabItems[0];
  const selectedStoreIds = Object.keys(checked).filter((id) => checked[id]);
  function panelFor(content) {
    return h3("div", {
      role: "tabpanel",
      id: activeTab.panelId,
      "aria-labelledby": activeTab.id,
      style: { marginTop: 14 }
    }, content);
  }
  function coletaPanel() {
    return panelFor([
      Field(t("timeoutDirect"), null, h3(import_client3.Input, {
        value: String(form.timeoutDirectSegundos),
        onChange: (event) => setForm((current) => ({ ...current, timeoutDirectSegundos: inputValue(event) }))
      })),
      Field(t("timeoutBrowser"), null, h3(import_client3.Input, {
        value: String(form.timeoutBrowserSegundos),
        onChange: (event) => setForm((current) => ({ ...current, timeoutBrowserSegundos: inputValue(event) }))
      })),
      Field(t("concurrency"), t("concurrencyHint"), h3(import_client3.Input, {
        value: String(form.concorrencia),
        onChange: (event) => setForm((current) => ({ ...current, concorrencia: inputValue(event) }))
      })),
      Field(t("chromiumPath"), t("chromiumHint"), h3(import_client3.Input, {
        value: form.chromiumPath,
        placeholder: "/root/.cache/ms-playwright/.../chrome",
        onChange: (event) => setForm((current) => ({ ...current, chromiumPath: inputValue(event) }))
      }))
    ]);
  }
  function opcoesPanel() {
    return panelFor(
      h3(
        "section",
        null,
        h3("h3", { style: { fontSize: 13, margin: "0 0 10px" } }, t("optionsReading")),
        Field(t("allowBrowser"), t("allowBrowserHint"), h3(import_client3.Switch, {
          checked: form.usarNavegador === true,
          label: t("allowBrowser"),
          onChange: () => setForm((current) => ({ ...current, usarNavegador: current.usarNavegador !== true }))
        }))
      )
    );
  }
  function lojasPanel() {
    return panelFor(
      h3(SearchableMultiSelect, {
        label: t("activeStores"),
        values: selectedStoreIds,
        options: stores.map((store) => ({ value: store.id, label: store.nome })),
        onChange: (values) => {
          const next = {};
          for (const store of stores) next[store.id] = values.includes(store.id);
          setChecked(next);
        },
        summary: (selected) => t("storesSelected").replace("{count}", String(selected.length)),
        placeholder: t("allStores"),
        searchLabel: t("searchStores"),
        emptyMessage: t("noStoresMatch"),
        clearLabel: t("clearStores")
      })
    );
  }
  function mercadoPanel() {
    return panelFor(
      h3(
        "section",
        null,
        h3("p", { style: { margin: "0 0 8px", fontSize: 13 } }, t("mlIntro")),
        h3(
          "p",
          { role: "status", style: { margin: "0 0 8px", fontSize: 13, fontWeight: 600 } },
          mlStatus?.connected ? `${t("mlConnected")}${mlStatus.userId ? `: ${mlStatus.userId}` : ""}` : t("mlNotConnected")
        ),
        h3("div", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", marginBottom: 4 } }, t("mlRedirectLabel")),
        h3("code", { style: { display: "block", fontSize: 12, marginBottom: 12, wordBreak: "break-all" } }, REDIRECT_URI),
        Field(t("mlClientId"), null, h3(import_client3.Input, { value: mlClientId, onChange: (event) => setMlClientId(inputValue(event)) })),
        Field(t("mlClientSecret"), t("mlSecretsNote"), h3(import_client3.Input, { type: "password", value: mlClientSecret, onChange: (event) => setMlClientSecret(inputValue(event)) })),
        h3(
          "div",
          { style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 } },
          h3(import_client3.Button, { onClick: () => void saveMlApp() }, t("mlSaveApp")),
          mlAuthUrl ? h3("a", { href: mlAuthUrl, target: "_blank", rel: "noreferrer", style: { fontSize: 13 } }, t("mlAuthorize")) : null
        ),
        Field(t("mlCodeLabel"), t("mlHowCode"), h3(import_client3.Input, { value: mlCode, placeholder: t("mlCodePlaceholder"), onChange: (event) => setMlCode(inputValue(event)) })),
        h3(import_client3.Button, { onClick: () => void exchangeMl() }, t("mlExchange")),
        mlMsg ? h3("span", { role: "status", style: { marginLeft: 10, fontSize: 13 } }, mlMsg) : null
      )
    );
  }
  const children = [
    h3("h2", { key: "title", style: { fontSize: 16, margin: "0 0 4px" } }, t("settingsTitle")),
    h3("p", { key: "subtitle", style: { margin: "0 0 16px", color: "var(--dsw-alias-label-secondary)", fontSize: 13 } }, t("settingsSubtitle"))
  ];
  if (error) {
    children.push(h3("p", { key: "error", role: "alert", style: { color: "var(--dsw-alias-state-error-primary)" } }, `${t("loadError")} ${error}`));
  }
  if (!form) {
    children.push(h3("p", { key: "loading" }, t("loading")));
  } else {
    children.push(
      h3(
        "div",
        { key: "form" },
        h3(import_client3.SegmentedTabs, {
          items: tabItems,
          value: activeTab.value,
          onChange: setTab,
          label: t("settingsCategories")
        }),
        tab === "coleta" ? coletaPanel() : tab === "opcoes" ? opcoesPanel() : tab === "lojas" ? lojasPanel() : mercadoPanel(),
        h3(
          "div",
          { key: "save-row", style: { marginTop: 16 } },
          h3(import_client3.Button, { key: "save", onClick: () => void save() }, t("saveSettings")),
          msg ? h3("span", { key: "msg", role: "status", style: { marginLeft: 10, fontSize: 13 } }, msg) : null
        )
      )
    );
  }
  return h3("div", {
    "data-plugin-settings": true,
    style: { padding: 16, color: "var(--dsw-alias-label-primary)", maxWidth: 640 }
  }, children);
}

// src/client/entry.js
var import_react4 = __toESM(require("react"), 1);
var h4 = import_react4.default.createElement;
var inject = ["slots", "locale"];
function apply(ctx) {
  setTranslate(ctx.locale.bind(NS));
  ctx.effect(() => ctx.locale.register(NS, { pt }), "placas-preco: dicion\xE1rios");
  ctx.slots.inject(
    "sidebar.panellist",
    () => ctx.slots.register(
      { name: "sidebar.panellist", id: PANEL_ID, order: 30, locale: NS, label: () => t("panel") },
      PanelIcon
    )
  );
  ctx.slots.inject(
    "main",
    () => ctx.slots.register(
      { name: "main", key: PANEL_ID, locale: NS, inject: () => ({ appCtx: ctx }) },
      Panel
    )
  );
  ctx.slots.inject(
    "plugins.bundle.config",
    () => ctx.slots.register(
      { name: "plugins.bundle.config", key: PACKAGE_NAME, locale: NS },
      (props) => h4(BundleSettings, { ...props || {}, ctx })
    )
  );
}

    })(module, exports, require);
    return { ...module.exports };
  },
});
