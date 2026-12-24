// Opt-in, read-only investigation of TrailerHero 1.7.3.1's artwork heuristic.
// Never retain URL, app ID, game title, raw status or media source. No timers
// or observers are added; the engine invokes this only during a short capture.
import { roleSelector, type Role, type RoleSelectors } from "./discovery";
import { routeCategory } from "./diagnostics";

const ASSET_SELECTOR = [
  "[style*='steam/apps']",
  "[style*='store_item_assets']",
  "[style*='/assets/']",
  "[style*='/customimages/']",
  "[style*='library_hero']",
  "img[src*='steam/apps']",
  "img[src*='store_item_assets']",
  "img[src*='/assets/']",
  "img[src*='/customimages/']",
  "img[src*='library_hero']",
  "a[href*='/app/']",
].join(",");
const ROLES: Role[] = [
  "detailInner",
  "detailHeader",
  "detailTopCapsule",
  "detailArt",
  "detailArtImage",
  "detailLogoRegion",
  "detailTitle",
  "detailOverview",
  "detailPlaySection",
];

function routeId(route: string): number | undefined {
  const match =
    route.match(/\/(?:routes\/)?library\/(?:app\/)?(\d{1,10})\/?(?=[?#\s]|$)/i) ??
    route.match(/\/(?:routes\/)?library\/collection\/[^/?#\s]+\/(\d{1,10})\/?(?=[?#\s]|$)/i);
  return appId(match?.[1]);
}

function appId(value?: string): number | undefined {
  if (!value || !/^\d{1,10}$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 && number <= 0xffffffff ? number : undefined;
}

// The same asset URL shapes used by TrailerHero; compare IDs transiently.
export function assetId(value: string): number | undefined {
  const route = routeId(value);
  if (route) return route;
  const patterns = [
    /(?:library|games?|app)\/(?:app\/)?(\d{1,10})(?:[/?#]|$)/i,
    /steam:\/\/(?:nav\/games\/details|rungameid|store)\/(\d{1,10})(?:[/?#]|$)/i,
    /[?&#](?:appid|appId|app_id)=(\d{1,10})(?:[&#]|$)/i,
    /(?:steam\/apps|store_item_assets\/steam\/apps|steamcommunity\/public\/images\/apps|\/assets)\/(\d{1,10})(?:\/|$)/i,
    /(?:config\/grid|config\\grid|\/grid\/|\\grid\\)(\d{1,10})(?:[._a-z-]|$)/i,
    /\/customimages\/(\d{1,10})(?:[a-z_]*)(?:[._/?#-]|$)/i,
  ];
  for (const pattern of patterns) {
    const id = appId(value.match(pattern)?.[1]);
    if (id) return id;
  }
  return undefined;
}

function textRoute(win: Window & typeof globalThis) {
  const getRoute = (w: Window) =>
    [w.location.href, w.location.pathname, w.location.hash, w.document.URL].join(" ").toLowerCase();
  try {
    if (win.opener) {
      const opener = getRoute(win.opener);
      if (
        /steamloopback\.host\/(?:routes\/)?(?:library|app|trailerhero|downloads|settings|store|search|home|login|oobe|controller)(?:[/?#\s]|$)/i.test(
          opener,
        )
      )
        return { text: opener, source: "opener" };
    }
  } catch {
    /* An inaccessible opener is not a route. */
  }
  return { text: getRoute(win), source: "local" };
}

function rectInfo(rect: DOMRect) {
  return [rect.x, rect.y, rect.width, rect.height].map(Math.round);
}

// Numeric score and reason are intentionally equivalent to the upstream
// heuristic; this is a diagnostic, not a replacement of its runtime.
export function artworkScore(
  rect: DOMRect,
  viewport: [number, number],
  tag: string,
  className: string,
  asset: string,
) {
  const [w, h] = viewport;
  if (
    rect.width < Math.min(420, w * 0.35) ||
    rect.height < Math.min(180, h * 0.28) ||
    rect.bottom <= 0 ||
    rect.right <= 0 ||
    rect.top >= h ||
    rect.left >= w
  )
    return { score: 0, rejected: "rect" };
  const a = asset.toLowerCase(),
    c = className.toLowerCase();
  if (a.includes("movie") || a.includes("trailer")) return { score: 0, rejected: "media" };
  const score =
    Math.min(900, (rect.width * rect.height) / 900) +
    Math.max(0, 260 - Math.abs(rect.top)) / 2 +
    (a.includes("library_hero") || c.includes("hero") ? 500 : 0) +
    (a.includes("/customimages/") && a.includes("_hero") ? 700 : 0) +
    (c.includes("background") || a.includes("page_bg") ? 180 : 0) -
    (tag === "IMG" && rect.height < h * 0.32 ? 350 : 0) -
    Math.max(0, Math.abs(rect.left) - 4) * 4 -
    Math.max(0, Math.abs(rect.top) - 8) * 4;
  return { score: Math.round(score), rejected: score <= 0 ? "score" : null };
}

type Runtime = {
  version?: unknown;
  playbackForeground?: boolean;
  currentTarget?: Element;
  pendingTarget?: Element;
  currentVideo?: HTMLVideoElement;
  currentFrame?: HTMLIFrameElement;
  currentAppId?: number;
  pendingAppId?: number;
  requestToken?: number;
  pendingRequestToken?: number;
  launchSuppressedUntil?: number;
  status?: unknown;
  lastPlaybackError?: unknown;
  needsYouTubeSearch?: boolean;
  needsSteamAppSearch?: boolean;
};

function safeStatus(status: unknown) {
  // English status categories only; neither localized text nor interpolated IDs
  // are stored. State flags and geometry remain useful with other languages.
  if (typeof status !== "string") return "unknown";
  if (/waiting for a game page/i.test(status)) return "waiting-page";
  if (/hero not found/i.test(status)) return "hero-not-found";
  if (/search|resolv|loading/i.test(status)) return "search/loading";
  if (/launch/i.test(status)) return "launch";
  if (/not playable|blocked|no trailer|failed|error/i.test(status)) return "error/unavailable";
  if (/trailer/i.test(status)) return "trailer";
  return "other";
}

export function inspectTrailer(doc: Document, roles: RoleSelectors) {
  const win = doc.defaultView;
  if (!win) return;
  const runtime = (win as unknown as { __trailerHeroRuntime?: Runtime }).__trailerHeroRuntime;
  const viewport: [number, number] = [win.innerWidth, win.innerHeight];
  const route = textRoute(win);
  const id = routeId(route.text);
  const roleSelectors = ROLES.map((role) => [role, roleSelector(roles, role)] as const).filter(
    ([, selector]) => !!selector,
  );
  const name = (element: Element) => {
    const role = roleSelectors.find(([, selector]) => element.matches(selector))?.[0];
    return role ?? element.tagName.toLowerCase();
  };
  const describe = (element?: Element | null) => {
    if (!element || !element.isConnected) return null;
    const style = win.getComputedStyle(element);
    return {
      role: name(element),
      parent: element.parentElement ? name(element.parentElement) : null,
      rect: rectInfo(element.getBoundingClientRect()),
      position: style.position,
      z: style.zIndex,
      opacity: style.opacity,
      visibility: style.visibility,
      overflow: style.overflow,
      display: style.display,
      target: element.classList.contains("trailerhero-target"),
    };
  };
  const nodes = Array.from(doc.querySelectorAll(ASSET_SELECTOR)).slice(0, 900);
  let matching = 0,
    accepted = 0;
  const candidates: {
    role: string;
    rect: number[];
    score: number;
    rejected: string | null;
    asset: string;
    selected: boolean;
  }[] = [];
  for (const node of nodes) {
    const asset = [
      node.getAttribute("style"),
      node.getAttribute("src"),
      node.getAttribute("href"),
      win.getComputedStyle(node).backgroundImage,
    ].join(" ");
    const found = assetId(asset);
    if (!found || (id && found !== id)) continue;
    const target = node.tagName === "IMG" ? node.parentElement : node;
    if (!(target instanceof win.HTMLElement)) continue;
    matching++;
    const rect = target.getBoundingClientRect();
    const result = artworkScore(rect, viewport, target.tagName, String(target.className), asset);
    if (!result.rejected) accepted++;
    candidates.push({
      role: name(target),
      rect: rectInfo(rect),
      ...result,
      asset: /library_hero|_hero/i.test(asset) ? "hero" : /logo/i.test(asset) ? "logo" : "other",
      selected: runtime?.currentTarget === target || runtime?.pendingTarget === target,
    });
  }
  candidates.sort((a, b) => b.score - a.score);
  const native = Object.fromEntries(
    roleSelectors.map(([role, selector]) => [role, describe(doc.querySelector(selector))]),
  );
  const video =
    runtime?.currentVideo ?? doc.querySelector<HTMLVideoElement>("video.trailerhero-video");
  const frame =
    runtime?.currentFrame ?? doc.querySelector<HTMLIFrameElement>("iframe.trailerhero-video");
  return {
    viewport,
    focus: doc.hasFocus(),
    hidden: doc.hidden,
    route: id
      ? "game-detail"
      : /library\/home|library_home|libraryhome/.test(route.text)
        ? "home"
        : routeCategory(win.location.pathname),
    routeSource: route.source,
    hasRouteAppId: !!id,
    styleInstalled: !!doc.getElementById("trailerhero-style"),
    runtime: runtime
      ? {
          version:
            typeof runtime.version === "string" && /^\d+(?:\.\d+){1,3}$/.test(runtime.version)
              ? runtime.version
              : "unknown",
          status: safeStatus(runtime.status),
          foreground: runtime.playbackForeground,
          appRecognized: !!runtime.currentAppId,
          pending: !!runtime.pendingAppId,
          request: runtime.requestToken,
          pendingRequest: runtime.pendingRequestToken,
          launchSuppressed: (runtime.launchSuppressedUntil ?? 0) > Date.now(),
          steamSearch: runtime.needsSteamAppSearch,
          youtubeSearch: runtime.needsYouTubeSearch,
          playbackError: !!runtime.lastPlaybackError,
          currentTarget: describe(runtime.currentTarget),
          pendingTarget: describe(runtime.pendingTarget),
        }
      : null,
    assets: { scanned: nodes.length, matching, accepted, candidates: candidates.slice(0, 4) },
    native,
    media: video
      ? {
          kind: "video",
          ...describe(video),
          readyState: video.readyState,
          paused: video.paused,
          time: Math.round(video.currentTime * 10) / 10,
          visible: video.classList.contains("trailerhero-visible"),
          error: video.error?.code ?? null,
        }
      : frame
        ? {
            kind: "iframe",
            ...describe(frame),
            visible: frame.classList.contains("trailerhero-visible"),
          }
        : null,
  };
}

export class TrailerCapture {
  private start = 0;
  private last = 0;
  private samples: { key: string; sample: object }[] = [];
  isActive() {
    return this.start > 0 && Date.now() - this.start <= 150_000;
  }
  begin() {
    this.start = Date.now();
    this.last = 0;
    this.samples = [];
  }
  sample(doc: Document, roles: RoleSelectors, clean: boolean, mode: string) {
    const now = Date.now();
    if (!this.start || now - this.start > 150_000 || now - this.last < 2200) return;
    this.last = now;
    try {
      const sample = inspectTrailer(doc, roles);
      // Don't fill the report while browsing Home or changing options.
      if (sample?.route !== "game-detail" && !sample?.native.detailTopCapsule) return;
      const key = `${clean ? (mode === "clean-css-only" ? "css-only" : "clean") : "native"}:${sample?.focus && !sample.hidden ? "focused" : "unfocused"}`;
      const same = this.samples.filter((entry) => entry.key === key);
      const limit = key.endsWith(":focused") ? 5 : 1;
      if (same.length >= limit) this.samples.splice(this.samples.indexOf(same[0]!), 1);
      this.samples.push({ key, sample: { ms: now - this.start, clean, mode, ...sample } });
    } catch {
      /* Report remains usable when a native window is closing. */
    }
  }
  finish() {
    const report = {
      diagnostic: "TrailerHero compatibility",
      version: "0.5.25",
      capturedAt: new Date().toISOString(),
      samples: this.samples.map(({ sample }) => sample),
    };
    // Keep the backend's existing 128 KiB report limit, even on unusual clients.
    // All retained fields are ASCII state/geometry, not arbitrary user strings.
    while (JSON.stringify(report, null, 2).length > 112_000 && report.samples.length > 1)
      report.samples.shift();
    this.start = 0;
    return report;
  }
  reset() {
    this.start = 0;
    this.last = 0;
    this.samples = [];
  }
}
