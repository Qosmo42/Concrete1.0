// Bounded, session-local diagnostics. No continuous animation-frame loop,
// raw URLs, game titles, identifiers, or script source text.
export type DiagnosticMode =
  | "normal"
  | "legacy-frost"
  | "no-palette"
  | "no-keepalive"
  | "fast-keepalive"
  | "no-global-watchers"
  | "no-backdrops"
  | "visible-scrims"
  | "overlay-only"
  | "content-frost"
  | "clean-css-only"
  | "static-css";

// A zero-radius filter is still a backdrop-filter. For this explicit test
// mode only, replace our own filter declarations with the CSS keyword none.
// Preserve the priority and all normal-mode CSS byte-for-byte.
export function diagnosticCss(css: string, mode: DiagnosticMode): string {
  if (mode !== "no-backdrops" && mode !== "content-frost") return css;
  return css.replace(
    /((?:-webkit-)?backdrop-filter:\s*)[^;{}]+/g,
    (declaration, prefix: string) =>
      prefix + "none" + (/!important\s*$/.test(declaration) ? "!important" : ""),
  );
}
export type TraceKind =
  | "route"
  | "attach"
  | "detach"
  | "css-write"
  | "css-reattach"
  | "palette-write"
  | "palette-restore"
  | "detail-enter"
  | "detail-exit"
  | "detail-cloud-attach"
  | "detail-cloud-detach"
  | "mode"
  | "slow-frame"
  | "slow-task";
type TraceEntry = {
  ms: number;
  event: TraceKind;
  scope?: string;
  count?: number;
  duration?: number;
  renderMs?: number;
  afterStyleLayoutStartMs?: number;
  forcedStyleLayoutMs?: number;
  scriptCount?: number;
  scriptMs?: number;
  scriptPauseMs?: number;
  topScripts?: string[];
};
const LIMIT = 160;
const round = (n: number) => Math.round(n * 10) / 10;

export function routeCategory(path: unknown): string {
  if (typeof path !== "string") return "unknown";
  if (/^\/library\/home\/?$/.test(path)) return "home";
  if (/^\/library\/(?:app\/\d+|collection\/[^/]+\/\d+)\/?$/.test(path)) return "game-detail";
  if (path.startsWith("/library/")) return "library";
  if (path.startsWith("/settings/") || path === "/settings") return "settings";
  if (path.startsWith("/game") || path.startsWith("/launch")) return "game-or-launch";
  return "other";
}

type ScriptTiming = {
  duration?: number;
  forcedStyleAndLayoutDuration?: number;
  pauseDuration?: number;
  sourceURL?: string;
  sourceFunctionName?: string;
  sourceCharPosition?: number;
  invokerType?: string;
  windowAttribution?: string;
};

const finiteDuration = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0;

/** Optional, bounded attribution for an explicitly requested capture.
 * Never export URLs, function names, invokers, or raw script text. A URL
 * category is a hint, not proof of ownership; opaque sources stay opaque.
 */
export class ScriptAttribution {
  private seed = (Math.random() * 0xffffffff) >>> 0;
  private labels = new Map<number, number>();

  private label(script: ScriptTiming): string {
    const url = typeof script.sourceURL === "string" ? script.sourceURL.slice(0, 2048) : "";
    const lower = url.toLowerCase();
    const category = !url
      ? "unattributed"
      : /frosted(?:%20|%2520|[-_ ])fluorite/.test(lower)
        ? "frosted-fluorite"
        : /^(blob|data):/.test(lower)
          ? "opaque"
          : /\/plugins\//.test(lower)
            ? "plugin-path"
            : /decky/.test(lower)
              ? "decky-path"
              : /steamloopback\.host|\/steamui\/|steamstatic\.com/.test(lower)
                ? "steam-ui-path"
                : "other";
    if (!url) return category;
    const name =
      typeof script.sourceFunctionName === "string" ? script.sourceFunctionName.slice(0, 128) : "";
    const position = finiteDuration(script.sourceCharPosition);
    let hash = this.seed;
    for (const ch of url + ":" + position + ":" + name)
      hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    let id = this.labels.get(hash);
    if (id === undefined && this.labels.size < 256) {
      id = this.labels.size + 1;
      this.labels.set(hash, id);
    }
    return id === undefined ? category : category + "#" + id;
  }

  summarize(scripts: readonly ScriptTiming[]) {
    const duration = (script: ScriptTiming) => finiteDuration(script.duration);
    const kind = (script: ScriptTiming) =>
      [
        "user-callback",
        "event-listener",
        "resolve-promise",
        "reject-promise",
        "classic-script",
        "module-script",
      ].includes(script.invokerType ?? "")
        ? script.invokerType
        : "unknown";
    const window = (script: ScriptTiming) =>
      ["self", "descendant", "ancestor", "same-page", "other"].includes(
        script.windowAttribution ?? "",
      )
        ? script.windowAttribution
        : "unknown";
    const top = [...scripts].sort((a, b) => duration(b) - duration(a)).slice(0, 4);
    return {
      scriptCount: scripts.length,
      scriptMs: round(scripts.reduce((total, script) => total + duration(script), 0)),
      scriptPauseMs: round(
        scripts.reduce((total, script) => total + finiteDuration(script.pauseDuration), 0),
      ),
      // Compact human-readable rows keep the full capture below the backend's
      // size cap. The anonymous # label is comparable within this capture only.
      topScripts: top.map(
        (script) =>
          `${this.label(script)} | ${kind(script)} | ${window(script)} | ${round(duration(script))}ms | forced ${round(finiteDuration(script.forcedStyleAndLayoutDuration))}ms | pause ${round(finiteDuration(script.pauseDuration))}ms`,
      ),
    };
  }
}

export class LifecycleTrace {
  private history: TraceEntry[] = [];
  private slowFrames: TraceEntry[] = [];
  private counts: Partial<Record<TraceKind, number>> = {};
  private frameObserver?: PerformanceObserver;
  private observedDocument?: Document;
  private frameAPI: string = "unavailable";
  private started = Date.now();
  private lastRoute = "";
  private attribution?: ScriptAttribution;

  constructor(attributed = false) {
    if (attributed) this.attribution = new ScriptAttribution();
  }

  mark(event: TraceKind, scope?: string, count?: number, duration?: number): void {
    this.push({
      ms: Date.now() - this.started,
      event,
      scope,
      count,
      duration: duration === undefined ? undefined : round(duration),
    });
  }
  route(path: unknown): void {
    const category = routeCategory(path);
    // Do not retain the app identifier, even if navigating between game pages.
    this.lastRoute = category;
    this.mark("route", category);
  }
  private push(entry: TraceEntry): void {
    this.counts[entry.event] = (this.counts[entry.event] ?? 0) + 1;
    const ring =
      entry.event === "slow-frame" || entry.event === "slow-task" ? this.slowFrames : this.history;
    ring.push(entry);
    if (ring.length > LIMIT) ring.shift();
  }
  // Long Animation Frames include browser rendering after JavaScript yields.
  // Older Steam CEF builds may offer only longtask; never create a polling loop.
  observe(doc: Document): void {
    if (this.observedDocument === doc) return;
    this.disconnect();
    this.observedDocument = doc;
    const win = doc.defaultView;
    const Observer = win?.PerformanceObserver;
    const supported = Observer?.supportedEntryTypes ?? [];
    const type = supported.includes("long-animation-frame")
      ? "long-animation-frame"
      : supported.includes("longtask")
        ? "longtask"
        : undefined;
    if (!Observer || !type || !win) return;
    const origin = win.performance.timeOrigin;
    try {
      this.frameObserver = new Observer((list) => {
        if (this.observedDocument !== doc) return;
        for (const entry of list.getEntries()) {
          const frame = entry as PerformanceEntry & {
            renderStart?: number;
            styleAndLayoutStart?: number;
            scripts?: ScriptTiming[];
          };
          const end = frame.startTime + frame.duration;
          this.push({
            ms: round(origin + frame.startTime - this.started),
            event: type === "long-animation-frame" ? "slow-frame" : "slow-task",
            duration: round(frame.duration),
            renderMs: frame.renderStart ? round(Math.max(0, end - frame.renderStart)) : undefined,
            afterStyleLayoutStartMs: frame.styleAndLayoutStart
              ? round(Math.max(0, end - frame.styleAndLayoutStart))
              : undefined,
            ...(frame.scripts && this.attribution?.summarize(frame.scripts)),
            forcedStyleLayoutMs: frame.scripts
              ? round(
                  frame.scripts.reduce(
                    (total, script) => total + (script.forcedStyleAndLayoutDuration ?? 0),
                    0,
                  ),
                )
              : undefined,
          });
        }
      });
      this.frameObserver.observe({ type, buffered: false });
      this.frameAPI = type;
    } catch {
      this.disconnect();
    }
  }
  disconnect(): void {
    this.frameObserver?.disconnect();
    this.frameObserver = undefined;
    this.observedDocument = undefined;
    this.frameAPI = "unavailable";
  }
  report() {
    return {
      startedAt: new Date(this.started).toISOString(),
      frameAPI: this.frameAPI,
      lastRoute: this.lastRoute,
      counts: { ...this.counts },
      events: [...this.history, ...this.slowFrames].sort((a, b) => a.ms - b.ms),
    };
  }
}
