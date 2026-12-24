// Opt-in capture of native Home return transitions. No DOM changes, forced
// focus, computed geometry, persistent polling or raw game/artwork identifiers.
import { roleSelector, type RoleSelectors } from "./discovery";
import { LifecycleTrace, routeCategory } from "./diagnostics";
import { assetId } from "./trailerDiagnostic";

const CAPTURE_MS = 120_000;
const RETURN_MS = 2_500;
const DETAIL_MS = 8_000;
const DETAIL_SAMPLE_MS = 100;
const MAX_EVENTS = 400;
const MAX_REPORT_SIZE = 110_000;
const round = (n: number) => Math.round(n * 10) / 10;

type Context = { enabled: boolean; mode: string };
type Entry = { ms: number; event: string; [key: string]: unknown };
type ObserveRoute = (callback: (path: unknown, changed: boolean) => void) => () => void;

/** Assign small session-local labels rather than exporting a URL, app ID,
 * class list, or a reversible hash of it. Only salted digests are retained. */
export class AnonymousTokens {
  private seed = (Math.random() * 0xffffffff) >>> 0;
  private tokens = new Map<number, number>();

  token(kind: string, value: string | number | undefined): number | null {
    if (value === undefined || value === "") return null;
    let hash = this.seed;
    const raw = String(value);
    const bounded = raw.length > 2048 ? raw.slice(0, 1024) + raw.slice(-1024) + raw.length : raw;
    for (const char of kind + ":" + bounded) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const prior = this.tokens.get(hash);
    if (prior !== undefined) return prior;
    if (this.tokens.size >= 256) return null;
    const next = this.tokens.size + 1;
    this.tokens.set(hash, next);
    return next;
  }

  game(value: string | undefined): number | null {
    return value && value.length <= 4096 ? this.token("game", assetId(value)) : null;
  }
}

function sources(element: Element): string[] {
  const result: string[] = [];
  if (element.tagName === "IMG") {
    const img = element as HTMLImageElement;
    const source = img.currentSrc || img.getAttribute("src");
    if (source) result.push(source);
  }
  const inline = (element as HTMLElement).style?.backgroundImage;
  if (inline)
    for (const match of inline.matchAll(/url\(["']?([^"')]+)["']?\)/g))
      if (match[1]) result.push(match[1]);
  return result.slice(0, 3);
}

function cardGame(card: Element | undefined, tokens: AnonymousTokens): number | null {
  if (!card) return null;
  const explicit = card.getAttribute("data-appid");
  if (explicit && /^\d{1,10}$/.test(explicit)) return tokens.token("game", Number(explicit));
  for (const element of [
    card,
    ...Array.from(card.querySelectorAll("img,[style*='url('],a[href]")).slice(0, 8),
  ]) {
    const values = [...sources(element), element.getAttribute("href") ?? ""];
    for (const value of values) {
      const game = tokens.game(value);
      if (game !== null) return game;
    }
  }
  return null;
}

/** Read only the verified Home subtree. No layout or computed-style reads:
 * comparing the DOM state with the visible flash distinguishes state from paint. */
export class HomeSnapshot {
  private rootSelector: string;
  private carouselSelector: string;
  private cardSelector: string;
  private heroSelector: string;
  private ringSelector: string;
  private detailSelector: string;
  private artSelector: string;
  private dockSelector: string;
  private nodes = new WeakMap<Element, number>();
  private nextNode = 0;

  constructor(
    roles: RoleSelectors,
    private readonly tokens: AnonymousTokens,
  ) {
    this.rootSelector = roleSelector(roles, "homeRoot");
    this.carouselSelector = roleSelector(roles, "nativeCarousel");
    this.cardSelector = roleSelector(roles, "nativeCard");
    this.heroSelector = roleSelector(roles, "homeHero");
    this.ringSelector = roleSelector(roles, "homeFocusRing");
    this.detailSelector = roleSelector(roles, "detailInner");
    this.artSelector = roleSelector(roles, "detailTopCapsule");
    this.dockSelector = roleSelector(roles, "detailPlaySection");
  }

  private node(element: Element | undefined | null): number | null {
    if (!element) return null;
    const known = this.nodes.get(element);
    if (known !== undefined) return known;
    const id = ++this.nextNode;
    this.nodes.set(element, id);
    return id;
  }

  read(doc: Document) {
    const roots = this.rootSelector ? doc.querySelectorAll(this.rootSelector) : [];
    const root = roots[0] ?? null;
    const carousel =
      root && this.carouselSelector ? root.querySelector(this.carouselSelector) : null;
    const cards =
      carousel && this.cardSelector
        ? Array.from(carousel.querySelectorAll(this.cardSelector))
            .filter((card) => {
              const parent = card.parentElement?.closest(this.cardSelector);
              return !parent || !carousel.contains(parent);
            })
            .slice(0, 40)
        : [];
    const active = cards.findIndex(
      (card) => card.matches(".gpfocus") || !!card.querySelector(".gpfocus"),
    );
    const within = cards.findIndex(
      (card) => card.matches(".gpfocuswithin") || !!card.querySelector(".gpfocuswithin"),
    );
    const domFocus = cards.findIndex((card) => card.contains(doc.activeElement));
    const selected = active >= 0 ? active : within >= 0 ? within : domFocus;
    const heroes =
      root && this.heroSelector
        ? Array.from(root.querySelectorAll(this.heroSelector)).slice(0, 4)
        : [];
    const inlineOpacity = (element: Element) => {
      const value = (element as HTMLElement).style?.opacity;
      return value && Number.isFinite(Number(value)) ? Number(value) : null;
    };
    const assets = [];
    const seen = new Set<Element>();
    for (const hero of heroes) {
      for (const element of [
        hero,
        ...Array.from(hero.querySelectorAll("img,[style*='url(']")).slice(0, 8),
      ]) {
        if (seen.has(element)) continue;
        seen.add(element);
        for (const source of sources(element)) {
          const inline = (element as HTMLElement).style;
          assets.push({
            node: this.node(element),
            art: this.tokens.token("art", source),
            game: this.tokens.game(source),
            appearance: this.tokens.token("class", element.getAttribute("class") ?? ""),
            hidden: element.hasAttribute("hidden") || inline?.display === "none",
            opacity: inlineOpacity(element),
            loaded: element.tagName === "IMG" ? (element as HTMLImageElement).complete : null,
          });
          if (assets.length >= 8) break;
        }
        if (assets.length >= 8) break;
      }
      if (assets.length >= 8) break;
    }
    const ring = this.ringSelector ? doc.querySelector(this.ringSelector) : null;
    return {
      themed: doc.documentElement.hasAttribute("data-frosted-fluorite"),
      roots: roots.length,
      root: this.node(root),
      rootAppearance: this.tokens.token("class", root?.getAttribute("class") ?? ""),
      carousel: this.node(carousel),
      carouselAppearance: this.tokens.token("class", carousel?.getAttribute("class") ?? ""),
      bigArt: root?.classList.contains("BigArtMode") ?? false,
      markedHome: root?.hasAttribute("data-ff-native-home") ?? false,
      cardCount: cards.length,
      active,
      within,
      domFocus,
      firstGame: cardGame(cards[0], this.tokens),
      selectedGame: cardGame(cards[selected], this.tokens),
      hero: heroes.map((element) => ({
        node: this.node(element),
        appearance: this.tokens.token("class", element.getAttribute("class") ?? ""),
        opacity: inlineOpacity(element),
        hidden:
          element.hasAttribute("hidden") || (element as HTMLElement).style?.display === "none",
      })),
      assets,
      ring: this.node(ring),
      ringAppearance: this.tokens.token("class", ring?.getAttribute("class") ?? ""),
    };
  }

  detail(doc: Document) {
    const inner = this.detailSelector ? doc.querySelector<HTMLElement>(this.detailSelector) : null;
    const art = inner && this.artSelector ? inner.querySelector(this.artSelector) : null;
    const dock = inner && this.dockSelector ? inner.querySelector(this.dockSelector) : null;
    const hltb = inner?.querySelector("#hltb-for-deck") ?? null;
    const bar = hltb?.querySelector(".hltb-info");
    const mode = bar?.classList.contains("hltb-info-clean")
      ? "clean"
      : bar?.classList.contains("hltb-info-clean-default")
        ? "clean-default"
        : bar
          ? "default"
          : hltb
            ? "empty"
            : "absent";
    const variable = (name: string) => {
      const value = inner?.style.getPropertyValue(name);
      return value && /^\d+px$/.test(value) ? Number.parseFloat(value) : null;
    };
    const targets = new Map<Element, string>();
    if (art) targets.set(art, "art");
    if (dock) targets.set(dock, "dock");
    if (hltb) targets.set(hltb, "hltb");
    return {
      state: {
        themed: doc.documentElement.hasAttribute("data-frosted-fluorite"),
        inner: this.node(inner),
        art: this.node(art),
        dock: this.node(dock),
        hltb: this.node(hltb),
        hltbMode: mode,
        controlsHeight: variable("--ff-detail-controls-height"),
        artTop: variable("--ff-detail-art-top"),
      },
      targets,
    };
  }
}

export class HomeTransitionCapture {
  private started?: number;
  private doc?: Document;
  private snapshot?: HomeSnapshot;
  private tokens?: AnonymousTokens;
  private context?: () => Context;
  private release?: () => void;
  private expiry?: ReturnType<typeof setTimeout>;
  private frame?: number;
  private resize?: ResizeObserver;
  private resizeTargets = new Map<Element, string>();
  private route: "home" | "game-detail" | "other" = "other";
  private detailLastSample = 0;
  private until = 0;
  private lastFrame = 0;
  private previous = "";
  private events: Entry[] = [];
  private dropped = 0;
  private sampleCount = 0;
  private maxSampleMs = 0;
  private stamp = "unknown";
  private renderTrace?: LifecycleTrace;
  private rendering?: ReturnType<LifecycleTrace["report"]>;

  begin(
    doc: Document,
    roles: RoleSelectors,
    stamp: string,
    context: () => Context,
    observe: ObserveRoute,
  ): void {
    this.reset();
    this.started = performance.now();
    this.doc = doc;
    this.tokens = new AnonymousTokens();
    this.snapshot = new HomeSnapshot(roles, this.tokens);
    this.context = context;
    this.stamp = stamp;
    this.renderTrace = new LifecycleTrace(true);
    this.renderTrace.observe(doc);
    this.record("start", context());
    this.release = observe((path, changed) => {
      const route = routeCategory(path);
      this.renderTrace?.route(path);
      this.record("route", {
        route,
        game: typeof path === "string" ? this.tokens?.game(path) : null,
        changed,
        ...context(),
      });
      // Route notification precedes the new DOM commit. Capture the Home
      // state at departure and subsequent frames on return. Observe geometry
      // on the detail route without synchronously forcing layout.
      try {
        this.cancelFrame();
        if (route === "home" || route === "game-detail") this.sampleHome("route-boundary");
        this.route = route === "home" || route === "game-detail" ? route : "other";
        if (changed && this.route !== "other") this.burst(this.route);
      } catch {
        // Diagnostic code must never throw into native navigation.
        this.record("capture-unavailable", {});
      }
    });
    this.expiry = setTimeout(() => this.stop(), CAPTURE_MS);
  }

  private record(event: string, fields: Record<string, unknown>): void {
    if (this.started === undefined) return;
    if (this.events.length >= MAX_EVENTS) {
      this.events.shift();
      this.dropped++;
    }
    this.events.push({ ms: round(performance.now() - this.started), event, ...fields });
  }

  private sampleHome(reason: string, gap?: number): void {
    if (!this.doc || !this.snapshot) return;
    const start = performance.now();
    try {
      const state = this.snapshot.read(this.doc);
      const key = JSON.stringify(state);
      if (reason !== "frame" || key !== this.previous || (gap ?? 0) > 35) {
        this.record(reason, { gap: gap === undefined ? null : round(gap), ...state });
        this.previous = key;
      }
      this.sampleCount++;
    } catch {
      this.record("sample-unavailable", {});
    } finally {
      this.maxSampleMs = Math.max(this.maxSampleMs, performance.now() - start);
    }
  }

  private sampleDetail(): void {
    if (!this.doc || !this.snapshot) return;
    const start = performance.now();
    try {
      const { state, targets } = this.snapshot.detail(this.doc);
      const key = JSON.stringify(state);
      if (key !== this.previous) {
        this.record("detail", state);
        this.previous = key;
      }
      if (!this.resize && this.doc.defaultView?.ResizeObserver) {
        this.resize = new this.doc.defaultView.ResizeObserver((entries) => {
          for (const entry of entries) {
            const target = this.resizeTargets.get(entry.target);
            if (!target) continue;
            this.record("resize", {
              target,
              width: round(entry.contentRect.width),
              height: round(entry.contentRect.height),
            });
          }
        });
      }
      for (const element of this.resizeTargets.keys())
        if (!targets.has(element)) this.resize?.unobserve(element);
      for (const element of targets.keys())
        if (!this.resizeTargets.has(element)) this.resize?.observe(element);
      this.resizeTargets = targets;
      this.sampleCount++;
    } catch {
      this.record("sample-unavailable", {});
    } finally {
      this.maxSampleMs = Math.max(this.maxSampleMs, performance.now() - start);
    }
  }

  private burst(route: "home" | "game-detail"): void {
    this.cancelFrame();
    const win = this.doc?.defaultView;
    if (!win || typeof win.requestAnimationFrame !== "function") return;
    this.until = performance.now() + (route === "home" ? RETURN_MS : DETAIL_MS);
    this.lastFrame = 0;
    this.detailLastSample = 0;
    this.previous = "";
    const next = (timestamp: number) => {
      this.frame = undefined;
      if (this.started === undefined || performance.now() >= this.until) {
        this.cancelFrame();
        return;
      }
      const gap = this.lastFrame ? timestamp - this.lastFrame : undefined;
      this.lastFrame = timestamp;
      if (route === "home") this.sampleHome("frame", gap);
      else if (!this.detailLastSample || timestamp - this.detailLastSample >= DETAIL_SAMPLE_MS) {
        this.detailLastSample = timestamp;
        this.sampleDetail();
      }
      this.frame = win.requestAnimationFrame(next);
    };
    this.frame = win.requestAnimationFrame(next);
  }

  private cancelFrame(): void {
    try {
      if (this.frame !== undefined) this.doc?.defaultView?.cancelAnimationFrame(this.frame);
    } catch {
      /* Native document closed. */
    }
    this.frame = undefined;
    this.until = 0;
    try {
      this.resize?.disconnect();
    } catch {
      /* Native document closed. */
    }
    this.resize = undefined;
    this.resizeTargets.clear();
  }

  work(name: string, duration: number): void {
    if (
      this.started === undefined ||
      (name !== "refresh" && name !== "detailRoute" && performance.now() >= this.until)
    )
      return;
    if (name !== "refresh" && duration < 0.5) return;
    this.record("work", { name, duration: round(duration), ...this.context?.() });
  }

  private stop(): void {
    this.cancelFrame();
    if (this.renderTrace) {
      this.rendering = this.renderTrace.report();
      this.renderTrace.disconnect();
      this.renderTrace = undefined;
    }
    clearTimeout(this.expiry);
    this.expiry = undefined;
    try {
      this.release?.();
    } catch {
      /* Native route wrapper closed. */
    }
    this.release = undefined;
    this.started = undefined;
    this.snapshot = undefined;
    this.tokens = undefined;
    this.context = undefined;
    this.doc = undefined;
  }

  finish() {
    this.stop();
    const report = {
      diagnostic: "Home return and detail geometry",
      version: "0.5.25",
      stamp: this.stamp,
      capturedAt: new Date().toISOString(),
      sampleCount: this.sampleCount,
      maxSampleMs: round(this.maxSampleMs),
      dropped: this.dropped,
      attributionTrimmed: 0,
      rendering: this.rendering,
      events: this.events,
    };
    // Script attribution is optional detail. Preserve the enabled/disabled
    // route comparisons by trimming the least significant entries first.
    if (report.rendering && JSON.stringify(report, null, 2).length > MAX_REPORT_SIZE) {
      for (const entry of report.rendering.events) {
        if (entry.topScripts && entry.topScripts.length > 2) {
          entry.topScripts = entry.topScripts.slice(0, 2);
          report.attributionTrimmed++;
        }
      }
    }
    if (report.rendering && JSON.stringify(report, null, 2).length > MAX_REPORT_SIZE) {
      const ranked = report.rendering.events
        .filter((entry) => entry.topScripts?.length)
        .sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0));
      for (const entry of ranked) {
        if (JSON.stringify(report, null, 2).length <= MAX_REPORT_SIZE) break;
        delete entry.topScripts;
        report.attributionTrimmed++;
      }
    }
    while (JSON.stringify(report, null, 2).length > MAX_REPORT_SIZE && report.events.length > 1) {
      report.events.shift();
      report.dropped++;
    }
    return report;
  }

  reset(): void {
    this.stop();
    this.events = [];
    this.rendering = undefined;
    this.dropped = 0;
    this.sampleCount = 0;
    this.maxSampleMs = 0;
    this.route = "other";
  }
}
