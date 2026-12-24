import {
  watchHome,
  watchDetails,
  watchPowerMenu,
  type DetailLayout,
  type HomeLayout,
} from "./layout";
import { CloudDock } from "./cloudDock";
import * as UI from "@decky/ui";
import { store } from "../store";
import {
  findRole,
  resolveRoles,
  scanClassModules,
  type ClassModule,
  roleSelector,
  type Registry,
  type Role,
} from "./discovery";
import { STYLE_ID, ThemeCssCache } from "./styles";
import { contentFrostCss } from "./frost";
import {
  discoverWindows,
  gamepadMode,
  isLiveDocument,
  mainGamepadDocument,
  observeBrowserViews,
  MainRouteObserver,
  RouteBranding,
  DetailRouteScope,
  type WindowKind,
  type WindowTargets,
} from "./windows";
import { NativePalette } from "./palette";
import { diagnosticCss, LifecycleTrace, type DiagnosticMode } from "./diagnostics";

import { TrailerCapture } from "./trailerDiagnostic";
import { HomeTransitionCapture } from "./homeTransitionDiagnostic";
import { HomeBackdrop } from "./homeBackdrop";
import { ART_ROUTE_HANDOFF, markArtworkHandoff } from "./artRoute";

const ROOT_ATTRIBUTE = "data-frosted-fluorite";
const TOAST_ATTRIBUTE = "data-ff-toast-host";
const HEALTH_CHECK_MS = 2500;
const FULL_FALLBACK_MS = 30_000;
const STYLESHEET_COALESCE_MS = 150;
const SETTINGS_DEBOUNCE_MS = 150;
const RECENT_REFRESH_LIMIT = 32;
const PHASES = [
  "classScan",
  "roleResolution",
  "windowDiscovery",
  "healthCheck",
  "cssBuild",
  "cloudScan",
  "paletteSync",
  "toastScan",
  "toastObserverScan",
] as const;
type Phase = (typeof PHASES)[number];
type PhaseStats = { calls: number; lastMs: number; maxMs: number; totalMs: number };
const emptyPhases = () =>
  Object.fromEntries(
    PHASES.map((name) => [name, { calls: 0, lastMs: 0, maxMs: 0, totalMs: 0 }]),
  ) as Record<Phase, PhaseStats>;
const round = (value: number) => Math.round(value * 100) / 100;

interface ManagedDocument {
  routeObserver?: MainRouteObserver;
  routePath?: unknown;
  homeBackdrop?: HomeBackdrop;
  sheets: CSSStyleSheet[];
  observedHead?: HTMLHeadElement;
  headObserver?: MutationObserver;
  styleWrites: number;
  styleReattachments: number;
  homeKey?: string;
  stopHome?: HomeLayout;
  detailKey?: string;
  details?: DetailLayout;
  detailRoute?: DetailRouteScope;
  tracedDetailRoute?: (active: boolean | undefined) => void;
  powerKey?: string;
  stopPower?: ReturnType<typeof watchPowerMenu>;
  cloud?: CloudDock;
  style: HTMLStyleElement;
  observer: MutationObserver | undefined;
  pending: ReturnType<typeof setTimeout> | undefined;
  toastHosts: Set<Element>;
  kind: WindowKind;
  paletteEdits: number;
  branding: RouteBranding;
}

export interface CompatibilityReport {
  version: string;
  capturedAt: string;
  stamp: string;
  documents: number;
  mappingCount: number;
  targets: {
    kind: WindowKind;
    paletteEdits: number;
    palette: ReturnType<NativePalette["report"]>;
    styleAttached: boolean;
    domElements: number;
    themeCssChars: number;
    styleWrites: number;
    styleReattachments: number;
    paletteActivity: ReturnType<NativePalette["activity"]>;
    cloudDock?: ReturnType<CloudDock["report"]>;
    detailLayout?: ReturnType<DetailLayout["report"]>;
    homeLayout?: ReturnType<HomeLayout["report"]>;
    powerWatcher?: ReturnType<ReturnType<typeof watchPowerMenu>["report"]>;
  }[];
  liveClassModules: number;
  runtime: {
    enabledRefreshes: number;
    healthChecks: number;
    healthCheckRefreshes: number;
    fallbackRefreshes: number;
    lastRefreshMs: number;
    maxRefreshMs: number;
    meanRefreshMs: number;
    recentSamples: number;
    recentMeanRefreshMs: number;
    recentMaxRefreshMs: number;
    sessionAgeMs: number;
    attachedDocuments: number;
    detachedDocuments: number;
    capturedViewDocuments: number;
    registeredRenderDocuments: number;
    phases: Record<Phase, { calls: number; lastMs: number; maxMs: number; meanMs: number }>;
  };
  appearance: { animationMs: number; blurPx: number; reducedEffects: boolean };
  browserViewObserver: boolean;
  diagnosticMode: DiagnosticMode;
  lifecycle: ReturnType<LifecycleTrace["report"]>;
  roles: Record<string, { mapped: number; legacy: number; present: number }>;
}

/** The stamp comes from Steam's SharedJSContext, not from the themed popup. */
export function steamStamp(): string {
  const stamp = window.CLSTAMP;
  return typeof stamp === "string" || typeof stamp === "number" ? String(stamp) : "unknown";
}

export function isGamingMode(target: Window = window): boolean {
  try {
    return (
      gamepadMode() ||
      mainGamepadDocument() === target.document ||
      findRole(target.document, resolveRoles(UI as unknown as Registry, steamStamp()), "root")
        .length > 0
    );
  } catch {
    return false;
  }
}

export class ThemeEngine {
  private trace = new LifecycleTrace();
  private trailerCapture = new TrailerCapture();
  private homeTransition = new HomeTransitionCapture();
  beginHomeTransition(): boolean {
    const doc = mainGamepadDocument();
    if (!doc || !isLiveDocument(doc)) return false;
    const stamp = steamStamp();
    const roles = resolveRoles(UI as unknown as Registry, stamp, this.liveModules);
    this.homeTransition.begin(
      doc,
      roles,
      stamp,
      () => ({ enabled: this.appliedSettings.enabled, mode: this.diagnosticMode }),
      (callback) => {
        // A separate opt-in subscription remains alive when the theme is off.
        const observer = new MainRouteObserver(callback);
        observer.sync(doc);
        return () => observer.dispose();
      },
    );
    return true;
  }
  finishHomeTransition() {
    return this.homeTransition.finish();
  }

  beginTrailerCapture(): void {
    this.trailerCapture.begin();
  }
  finishTrailerCapture() {
    return this.trailerCapture.finish();
  }
  private diagnosticMode: DiagnosticMode = "normal";
  getDiagnosticMode(): DiagnosticMode {
    return this.diagnosticMode;
  }
  setDiagnosticMode(mode: DiagnosticMode): void {
    if (this.diagnosticMode === mode) return;
    this.diagnosticMode = mode;
    this.trace.mark("mode", mode);
    this.refresh();
  }

  private documents = new Map<Document, ManagedDocument>();
  private roles = resolveRoles(UI as unknown as Registry);
  private liveModules: ClassModule[] = [];
  private lastScan = 0;
  private removeViewObserver: (() => void) | undefined;
  private viewDocuments = new Map<Document, WindowKind>();
  private scheduledRefresh: ReturnType<typeof setTimeout> | undefined;
  private scheduledDelay = 0;
  private lastViewScan = 0;

  private captureView = (doc: Document, kind: WindowKind): void => {
    if (this.viewDocuments.has(doc) || !isLiveDocument(doc)) return;
    this.viewDocuments.set(doc, kind);
    // GetRenderElement may be called during a native React render.
    // Schedule styling outside that render, and coalesce repeated calls.
    this.scheduleRefresh();
  };

  private scheduleRefresh(delay = 0): void {
    if (!this.appliedSettings.enabled || this.diagnosticMode === "static-css") return;
    if (this.scheduledRefresh !== undefined) {
      if (delay >= this.scheduledDelay) return;
      clearTimeout(this.scheduledRefresh);
    }
    this.scheduledDelay = delay;
    this.scheduledRefresh = setTimeout(() => {
      this.scheduledRefresh = undefined;
      this.refresh();
    }, delay);
  }

  private stopViewObserver(): void {
    clearTimeout(this.scheduledRefresh);
    this.scheduledRefresh = undefined;
    try {
      this.removeViewObserver?.();
    } catch {
      /* Native view destroyed. */
    }
    this.removeViewObserver = undefined;
    this.viewDocuments.clear();
    this.lastViewScan = 0;
  }

  private palette = new NativePalette();
  private cssCache = new ThemeCssCache();
  private renderDocuments = new Map<Document, { kind: WindowKind; count: number }>();

  /** A component's ownerDocument is conclusive evidence of its actual render target. */
  registerDocument(doc: Document, kind: WindowKind): () => void {
    if (!isLiveDocument(doc)) return () => {};
    const entry = this.renderDocuments.get(doc) ?? { kind, count: 0 };
    entry.kind = kind;
    entry.count++;
    this.renderDocuments.set(doc, entry);
    this.refresh();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (this.renderDocuments.get(doc) === entry && --entry.count <= 0)
        this.renderDocuments.delete(doc);
    };
  }
  private interval: ReturnType<typeof setInterval> | undefined;
  private unsubscribe: (() => void) | undefined;
  private settingsRefresh: ReturnType<typeof setTimeout> | undefined;
  private appliedSettings = store.get();
  private logo = "";
  private refreshCount = 0;
  private lastFullRefresh = 0;
  private healthChecks = 0;
  private healthCheckRefreshes = 0;
  private fallbackRefreshes = 0;
  private lastRefreshMs = 0;
  private totalRefreshMs = 0;
  private maxRefreshMs = 0;
  private recentRefreshes: number[] = [];
  private startedAt = 0;
  private attachedDocuments = 0;
  private detachedDocuments = 0;
  private phases = emptyPhases();

  private measure<T>(phase: Phase, run: () => T): T {
    const start = performance.now();
    try {
      return run();
    } finally {
      const elapsed = performance.now() - start;
      this.homeTransition.work(phase, elapsed);
      const stats = this.phases[phase];
      stats.calls++;
      stats.lastMs = elapsed;
      stats.maxMs = Math.max(stats.maxMs, elapsed);
      stats.totalMs += elapsed;
    }
  }
  start(logo: string): void {
    this.logo = logo;
    if (this.interval !== undefined) return;
    this.startedAt = performance.now();
    let previousSettings = store.get();
    this.appliedSettings = previousSettings;
    this.unsubscribe = store.subscribe(() => {
      // Saving status and persistence acknowledgements do not change the theme.
      const nextSettings = store.get();
      if (nextSettings === previousSettings) return;
      const toggled = nextSettings.enabled !== previousSettings.enabled;
      previousSettings = nextSettings;
      clearTimeout(this.settingsRefresh);
      this.settingsRefresh = undefined;
      const apply = () => {
        this.settingsRefresh = undefined;
        this.appliedSettings = nextSettings;
        this.refresh();
      };
      // Only continuous controls defer application. Normal toggles, choices,
      // loading, and disabling restore/apply immediately. Lifecycle refreshes
      // can still style new documents using the last applied snapshot.
      if (store.shouldDeferTheme() && !toggled)
        this.settingsRefresh = setTimeout(apply, SETTINGS_DEBOUNCE_MS);
      else apply();
    });
    this.refresh();
    this.interval = setInterval(() => this.healthCheck(), HEALTH_CHECK_MS);
  }

  private healthCheck(): void {
    if (
      !this.appliedSettings.enabled ||
      this.diagnosticMode === "no-keepalive" ||
      this.diagnosticMode === "static-css"
    )
      return;
    // Retain the old full-refresh cadence as a session-only A/B control and
    // while TrailerHero diagnostics are actively sampling.
    if (this.diagnosticMode === "fast-keepalive" || this.trailerCapture.isActive()) {
      this.refresh();
      return;
    }
    const elapsed = Date.now() - this.lastFullRefresh;
    if (elapsed < 0 || elapsed >= FULL_FALLBACK_MS) {
      this.fallbackRefreshes++;
      this.refresh();
      return;
    }
    this.healthChecks++;
    const changed = this.measure("healthCheck", () => {
      const documents = this.collectWindows();
      if (documents.size !== this.documents.size) return true;
      for (const [doc, kind] of documents) {
        const state = this.documents.get(doc);
        if (!state || state.kind !== kind) return true;
        try {
          state.routeObserver?.sync(doc);
          if (
            !state.style.isConnected ||
            doc.documentElement.getAttribute(ROOT_ATTRIBUTE) !== "" ||
            doc.documentElement.getAttribute("data-ff-window") !== kind ||
            state.observedHead !== (doc.head || undefined) ||
            state.sheets.length !== doc.styleSheets.length ||
            state.sheets.some((sheet, i) => sheet !== doc.styleSheets[i])
          )
            return true;
        } catch {
          return true;
        }
      }
      return false;
    });
    if (changed) {
      this.healthCheckRefreshes++;
      this.refresh();
    }
  }

  private refresh(): void {
    clearTimeout(this.scheduledRefresh);
    this.scheduledRefresh = undefined;
    // Constant-size diagnostics; no continuous logging or frame polling.
    const started = performance.now();
    if (!this.appliedSettings.enabled) {
      this.refreshTheme();
      this.homeTransition.work("refresh", performance.now() - started);
      return;
    }
    try {
      this.refreshTheme();
      this.lastFullRefresh = Date.now();
      if (this.trailerCapture.isActive()) {
        for (const [doc, state] of this.documents) {
          if (state.kind === "main") {
            this.trailerCapture.sample(
              doc,
              this.roles,
              this.appliedSettings.cleanDetails,
              this.diagnosticMode,
            );
            break;
          }
        }
      }
    } finally {
      const elapsed = performance.now() - started;
      this.homeTransition.work("refresh", elapsed);
      this.refreshCount++;
      this.lastRefreshMs = elapsed;
      this.totalRefreshMs += elapsed;
      this.maxRefreshMs = Math.max(this.maxRefreshMs, elapsed);
      this.recentRefreshes.push(elapsed);
      if (this.recentRefreshes.length > RECENT_REFRESH_LIMIT) this.recentRefreshes.shift();
    }
  }

  private collectWindows(): WindowTargets {
    const documents = this.measure("windowDiscovery", discoverWindows);
    for (const [doc, kind] of this.viewDocuments) {
      if (!isLiveDocument(doc)) this.viewDocuments.delete(doc);
      else documents.set(doc, kind);
    }
    for (const [doc, target] of this.renderDocuments) {
      if (!isLiveDocument(doc)) this.renderDocuments.delete(doc);
      else if (!documents.has(doc)) documents.set(doc, target.kind);
    }
    // Only for older clients where a verified native root exists in the current window.
    if (!documents.size && findRole(window.document, this.roles, "root").length)
      documents.set(window.document, "main");
    return documents;
  }

  private refreshTheme(): void {
    const settings = this.appliedSettings;
    if (!settings.enabled) {
      this.stopViewObserver();
      this.cleanupDocuments();
      return;
    }
    // Re-resolve on each coarse refresh: Decky may make mappings available
    // after a route or a new Steam module has loaded.
    if (Date.now() - this.lastScan > (this.liveModules.length ? 60000 : 15000)) {
      this.lastScan = Date.now();
      this.liveModules = this.measure("classScan", () =>
        scanClassModules(UI as unknown as Registry),
      );
    }
    this.roles = this.measure("roleResolution", () =>
      resolveRoles(UI as unknown as Registry, steamStamp(), this.liveModules),
    );
    const staticCss = this.diagnosticMode === "static-css";
    if (staticCss) this.stopViewObserver();
    if (!staticCss && !this.removeViewObserver && Date.now() - this.lastViewScan > 15000) {
      this.lastViewScan = Date.now();
      this.removeViewObserver = observeBrowserViews(steamStamp(), this.captureView);
    }
    const documents = this.collectWindows();
    for (const [doc, state] of this.documents) {
      if (!documents.has(doc)) this.detach(doc, state);
    }
    const css = this.measure(
      "cssBuild",
      () =>
        diagnosticCss(
          this.cssCache.get(
            settings,
            this.roles,
            this.logo,
            this.diagnosticMode === "visible-scrims" || this.diagnosticMode === "overlay-only"
              ? this.diagnosticMode
              : this.diagnosticMode === "legacy-frost"
                ? "full"
                : "native-surfaces",
          ),
          this.diagnosticMode,
        ) + (this.diagnosticMode === "content-frost" ? contentFrostCss(settings, this.roles) : ""),
    );
    for (const [doc, kind] of documents) {
      try {
        let state = this.documents.get(doc);
        if (!state) {
          const element = doc.createElement("style");
          element.id = STYLE_ID;
          (doc.head ?? doc.documentElement).append(element);
          state = {
            style: element,
            sheets: [],
            styleWrites: 0,
            styleReattachments: 0,
            observer: undefined,
            pending: undefined,
            toastHosts: new Set(),
            kind,
            paletteEdits: 0,
            branding: new RouteBranding(),
          };
          this.documents.set(doc, state);
          this.attachedDocuments++;
          this.trace.mark("attach", kind);
        }
        if (doc.documentElement.getAttribute(ROOT_ATTRIBUTE) !== "")
          doc.documentElement.setAttribute(ROOT_ATTRIBUTE, "");
        if (doc.documentElement.getAttribute("data-ff-window") !== kind)
          doc.documentElement.setAttribute("data-ff-window", kind);
        if (!state.style.isConnected) {
          (doc.head ?? doc.documentElement).append(state.style);
          state.styleReattachments++;
          this.trace.mark("css-reattach", kind);
        }
        if (state.style.textContent !== css) {
          state.style.textContent = css;
          state.styleWrites++;
          this.trace.mark("css-write", kind);
        }
        if (kind === "main" && !staticCss) {
          if (!state.routeObserver) {
            this.trace.observe(doc);
            state.routeObserver = new MainRouteObserver((path, changed) => {
              this.trace.route(path);
              if (this.diagnosticMode === "normal")
                markArtworkHandoff(doc, changed ? state.routePath : undefined, path);
              state.routePath = path;
              state.homeBackdrop?.onRoute(path);
              if (changed) this.scheduleRefresh();
            });
          }
          state.routeObserver.sync(doc);
        } else if (state.routeObserver) {
          state.routeObserver.dispose();
          state.routeObserver = undefined;
          state.routePath = undefined;
        }
        if (staticCss || kind !== "main" || this.diagnosticMode !== "normal")
          doc.documentElement.removeAttribute(ART_ROUTE_HANDOFF);
        state.kind = kind;
        state.branding.sync(doc, !staticCss && kind === "main" && settings.branding);
        const power =
          !staticCss &&
          this.diagnosticMode !== "no-global-watchers" &&
          settings.menus &&
          (kind === "main" || kind === "menu" || kind === "overlay");
        const powerKey = JSON.stringify([
          power,
          this.roles.contextHeader,
          this.roles.contextContainer,
          this.roles.contextContents,
        ]);
        if (state.powerKey !== powerKey) {
          state.stopPower?.();
          state.stopPower = power
            ? watchPowerMenu(
                doc,
                this.roles,
                () => {
                  // The localization store is owned by SharedJSContext.
                  try {
                    const title = window.LocalizationManager?.LocalizeString("#Power", true);
                    if (title && title !== "#Power") return title;
                  } catch {
                    /* Native localization may not be ready. */
                  }
                  return "Power";
                },
                (name, duration) => this.homeTransition.work(name, duration),
              )
            : undefined;
          state.powerKey = powerKey;
        }
        const details =
          !staticCss &&
          kind === "main" &&
          settings.gameDetails &&
          settings.cleanDetails &&
          this.diagnosticMode !== "clean-css-only";
        const home = !staticCss && kind === "main" && settings.home;
        const homeKey = JSON.stringify([
          home,
          this.diagnosticMode === "normal",
          this.roles.homeRoot,
          this.roles.homeScroll,
          this.roles.homeRecentHost,
          this.roles.homeFeed,
          this.roles.recent,
          this.roles.nativeCarousel,
          this.roles.nativeCard,
          this.roles.homeHero,
          this.roles.homeHeroImage,
          this.roles.homeHeroOutgoing,
          this.roles.homeHeroPreload,
          this.roles.detailHeroImage,
        ]);
        if (state.homeKey !== homeKey) {
          state.stopHome?.();
          state.homeBackdrop?.dispose();
          state.homeBackdrop =
            home && this.diagnosticMode === "normal"
              ? new HomeBackdrop(doc, this.roles)
              : undefined;
          state.homeBackdrop?.onRoute(state.routePath);
          state.stopHome = home
            ? watchHome(doc, this.roles, (name, duration) =>
                this.homeTransition.work(name, duration),
              )
            : undefined;
          state.homeKey = homeKey;
        }
        const detailKey = JSON.stringify([
          details,
          this.roles.detailRoot,
          this.roles.detailInner,
          this.roles.detailHeader,
          this.roles.detailOverview,
          this.roles.detailTopCapsule,
          this.roles.detailPlaySection,
          this.roles.detailCloud,
          this.roles.detailActionRow,
          this.roles.detailButtons,
          this.roles.detailScroll,
          this.roles.footer,
        ]);
        if (state.detailKey !== detailKey) {
          state.detailRoute?.dispose();
          state.details?.dispose();
          state.cloud?.dispose();
          state.cloud = undefined;
          state.details = undefined;
          state.detailRoute = undefined;
          state.tracedDetailRoute = undefined;
          if (details) {
            const target = state;
            target.details = watchDetails(
              doc,
              this.roles,
              (roots) => {
                if (!roots.length) {
                  if (target.cloud) {
                    const start = performance.now();
                    target.cloud.dispose();
                    this.trace.mark(
                      "detail-cloud-detach",
                      kind,
                      undefined,
                      performance.now() - start,
                    );
                  }
                  target.cloud = undefined;
                } else {
                  if (!target.cloud) {
                    target.cloud = new CloudDock(doc, this.roles);
                    this.trace.mark("detail-cloud-attach", kind);
                  }
                  this.measure("cloudScan", () => target.cloud?.setRoots(roots));
                }
              },
              (name, duration) => this.homeTransition.work(name, duration),
            );
            target.detailRoute = new DetailRouteScope();
            target.tracedDetailRoute = (active) => {
              const start = performance.now();
              target.details?.setRoute(active);
              this.homeTransition.work("detailRoute", performance.now() - start);
              if (active !== undefined)
                this.trace.mark(
                  active ? "detail-enter" : "detail-exit",
                  kind,
                  undefined,
                  performance.now() - start,
                );
            };
          }
          state.detailKey = detailKey;
        }
        const target = state;
        if (target.details) {
          target.detailRoute?.sync(doc, target.tracedDetailRoute ?? target.details.setRoute);
          target.details.refresh();
        }
        // Recolor native chrome even when every structural selector is unknown.
        if (staticCss || this.diagnosticMode === "no-palette") {
          const restored = this.palette.restore(doc);
          if (restored) this.trace.mark("palette-restore", kind, restored);
          state.paletteEdits = 0;
        } else {
          const before = this.palette.activity(doc);
          const started = performance.now();
          state.paletteEdits = this.measure("paletteSync", () =>
            this.palette.sync(doc, settings, target.style),
          );
          const after = this.palette.activity(doc);
          const writes =
            after.generation === before.generation ? after.writes - before.writes : after.writes;
          const restored =
            after.generation === before.generation
              ? after.restoredWrites - before.restoredWrites
              : after.restoredWrites;
          if (writes) this.trace.mark("palette-write", kind, writes, performance.now() - started);
          if (restored) this.trace.mark("palette-restore", kind, restored);
        }
        state.sheets = Array.from(doc.styleSheets);
        if (staticCss) {
          state.headObserver?.disconnect();
          state.headObserver = undefined;
          state.observedHead = undefined;
        } else this.observeStylesheets(doc, state);
        // The current client hosts toasts inside the native UI/browser view.
        // Never move Steam windows themselves. Only reposition verified hosts.
        if (
          !staticCss &&
          this.diagnosticMode !== "no-global-watchers" &&
          settings.notifications &&
          settings.notificationPosition !== "steam"
        ) {
          this.observeToasts(doc, state);
          this.measure("toastScan", () => this.scanToasts(doc, target));
        } else {
          this.stopToasts(state);
        }
      } catch {
        const state = this.documents.get(doc);
        if (state) this.detach(doc, state);
      }
    }
  }

  // Head-only observer: no document-wide class/attribute monitoring and no
  // reacting to our own stylesheet writes. CSSOM-only changes and styles
  // outside the head still have the bounded fallback/identity check.
  private observeStylesheets(doc: Document, state: ManagedDocument): void {
    const head = doc.head || undefined;
    if (state.observedHead === head) return;
    state.headObserver?.disconnect();
    state.headObserver = undefined;
    state.observedHead = head;
    const Observer = doc.defaultView?.MutationObserver;
    if (!head || !Observer) return;
    const isSheet = (node: Node) =>
      node !== state.style &&
      node.nodeType === 1 &&
      (node as Element).matches("style,link") &&
      !/(?:decky|plugin|theme|frosted)/i.test((node as Element).id);
    state.headObserver = new Observer((records) => {
      if (this.documents.get(doc) !== state) return;
      if (!state.style.isConnected) {
        this.scheduleRefresh();
        return;
      }
      if (
        records.some(
          (record) =>
            isSheet(record.target) ||
            (record.type === "characterData" &&
              !!record.target.parentElement &&
              isSheet(record.target.parentElement)) ||
            [...record.addedNodes, ...record.removedNodes].some(isSheet),
        )
      )
        this.scheduleRefresh(STYLESHEET_COALESCE_MS);
    });
    state.headObserver.observe(head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["href", "rel", "disabled", "media"],
    });
  }

  private observeToasts(doc: Document, state: ManagedDocument): void {
    if (state.observer || !doc.body) return;
    const Observer = doc.defaultView?.MutationObserver;
    if (!Observer) return;
    state.observer = new Observer(() => {
      if (state.pending !== undefined) return;
      state.pending = setTimeout(() => {
        state.pending = undefined;
        if (this.documents.get(doc) === state)
          this.measure("toastObserverScan", () => this.scanToasts(doc, state));
      }, 200);
    });
    // Child changes only: our CSS and attribute writes do not recursively trigger scans.
    state.observer.observe(doc.body, { childList: true, subtree: true });
  }

  private scanToasts(doc: Document, state: ManagedDocument): void {
    const next = new Set<Element>();
    const qam = roleSelector(this.roles, "qam");
    const known = roleSelector(this.roles, "toastHost");
    for (const toast of findRole(doc, this.roles, "toast")) {
      if (qam && toast.closest(qam)) continue;
      if (known && toast.closest(known)) continue;
      // Strict fallback for a single isolated toast. Do not move arbitrary
      // parents, take over native notification dispatch, or change timing.
      let parent = toast.parentElement;
      for (let depth = 0; parent && depth < 3; depth++, parent = parent.parentElement) {
        if (parent.children.length > 3 || parent === doc.body) break;
        const style = doc.defaultView?.getComputedStyle(parent);
        const rect = parent.getBoundingClientRect();
        const viewportWidth = doc.documentElement.clientWidth;
        const viewportHeight = doc.documentElement.clientHeight;
        if (
          style &&
          (style.position === "fixed" || style.position === "absolute") &&
          rect.width > 80 &&
          rect.height > 25 &&
          rect.width < viewportWidth * 0.8 &&
          rect.height < viewportHeight * 0.45 &&
          parent.querySelectorAll("button").length <= toast.querySelectorAll("button").length
        ) {
          next.add(parent);
          break;
        }
      }
    }
    for (const element of state.toastHosts)
      if (!next.has(element)) element.removeAttribute(TOAST_ATTRIBUTE);
    for (const element of next)
      if (element.getAttribute(TOAST_ATTRIBUTE) !== "") element.setAttribute(TOAST_ATTRIBUTE, "");
    state.toastHosts = next;
  }

  private stopToasts(state: ManagedDocument): void {
    state.observer?.disconnect();
    state.observer = undefined;
    clearTimeout(state.pending);
    state.pending = undefined;
    for (const host of state.toastHosts) host.removeAttribute(TOAST_ATTRIBUTE);
    state.toastHosts.clear();
  }

  private detach(doc: Document, state: ManagedDocument): void {
    this.documents.delete(doc);
    this.detachedDocuments++;
    this.trace.mark("detach", state.kind);
    if (state.kind === "main") this.trace.disconnect();
    // A destroyed native window can throw during teardown. Still release all
    // other observers, timers, patches and CSS ownership.
    for (const cleanup of [
      () => state.routeObserver?.dispose(),
      () => state.headObserver?.disconnect(),
      () => this.stopToasts(state),
      () => state.branding.dispose(),
      () => state.homeBackdrop?.dispose(),
      () => state.stopHome?.(),
      () => state.stopPower?.(),
      () => state.detailRoute?.dispose(),
      () => state.details?.dispose(),
      () => state.cloud?.dispose(),
      () => {
        const restored = this.palette.restore(doc);
        if (restored) this.trace.mark("palette-restore", state.kind, restored);
      },
      () => state.style.remove(),
      () => doc.documentElement.removeAttribute(ROOT_ATTRIBUTE),
      () => doc.documentElement.removeAttribute(ART_ROUTE_HANDOFF),
      () => doc.documentElement.removeAttribute("data-ff-window"),
    ]) {
      try {
        cleanup();
      } catch {
        /* Native window or resource already destroyed. */
      }
    }
  }

  private cleanupDocuments(): void {
    for (const [doc, state] of this.documents) this.detach(doc, state);
  }

  report(): CompatibilityReport {
    const roles: CompatibilityReport["roles"] = {};
    for (const key of Object.keys(this.roles) as Role[]) {
      const { resolved, fallback } = this.roles[key];
      const present = [...this.documents.keys()].reduce(
        (sum, doc) => sum + findRole(doc, this.roles, key).length,
        0,
      );
      roles[key] = { mapped: resolved.length, legacy: fallback.length, present };
    }
    return {
      version: "0.5.25",
      capturedAt: new Date().toISOString(),
      stamp: steamStamp(),
      documents: this.documents.size,
      mappingCount: Object.values(roles).filter((role) => role.mapped > 0).length,
      liveClassModules: this.liveModules.length,
      browserViewObserver: !!this.removeViewObserver,
      diagnosticMode: this.diagnosticMode,
      lifecycle: this.trace.report(),
      runtime: {
        enabledRefreshes: this.refreshCount,
        healthChecks: this.healthChecks,
        healthCheckRefreshes: this.healthCheckRefreshes,
        fallbackRefreshes: this.fallbackRefreshes,
        lastRefreshMs: round(this.lastRefreshMs),
        maxRefreshMs: round(this.maxRefreshMs),
        meanRefreshMs: round(this.totalRefreshMs / (this.refreshCount || 1)),
        recentSamples: this.recentRefreshes.length,
        recentMeanRefreshMs: round(
          this.recentRefreshes.reduce((a, b) => a + b, 0) / (this.recentRefreshes.length || 1),
        ),
        recentMaxRefreshMs: round(Math.max(0, ...this.recentRefreshes)),
        sessionAgeMs: round(Math.max(0, performance.now() - this.startedAt)),
        attachedDocuments: this.attachedDocuments,
        detachedDocuments: this.detachedDocuments,
        capturedViewDocuments: this.viewDocuments.size,
        registeredRenderDocuments: this.renderDocuments.size,
        phases: Object.fromEntries(
          PHASES.map((phase) => {
            const stats = this.phases[phase];
            return [
              phase,
              {
                calls: stats.calls,
                lastMs: round(stats.lastMs),
                maxMs: round(stats.maxMs),
                meanMs: round(stats.totalMs / (stats.calls || 1)),
              },
            ];
          }),
        ) as CompatibilityReport["runtime"]["phases"],
      },
      appearance: {
        animationMs: this.appliedSettings.animation,
        blurPx: this.appliedSettings.blur,
        reducedEffects: this.appliedSettings.reducedEffects,
      },
      targets: [...this.documents].map(([doc, state]) => ({
        kind: state.kind,
        paletteEdits: state.paletteEdits,
        palette: this.palette.report(doc),
        styleAttached: state.style.isConnected,
        // Snapshot only when explicitly producing a compatibility report.
        // Do not keep a live collection, scan DOM on the refresh path, or add a watcher.
        domElements: doc.getElementsByTagName("*").length,
        themeCssChars: state.style.textContent?.length ?? 0,
        styleWrites: state.styleWrites,
        styleReattachments: state.styleReattachments,
        paletteActivity: this.palette.activity(doc),
        cloudDock:
          state.cloud?.report() ??
          (state.details
            ? {
                patchedRows: 0,
                mountedButtons: 0,
                nativeFallbacks: 0,
                activeRoots: 0,
                scans: 0,
                statusSyncs: 0,
                maxStatusSyncMs: 0,
              }
            : undefined),
        detailLayout: state.details?.report(),
        homeLayout: state.stopHome?.report(),
        powerWatcher: state.stopPower?.report(),
      })),
      roles,
    };
  }

  dispose(): void {
    clearInterval(this.interval);
    this.interval = undefined;
    clearTimeout(this.settingsRefresh);
    this.settingsRefresh = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.cssCache.clear();
    this.stopViewObserver();
    this.cleanupDocuments();
    this.renderDocuments.clear();
    this.liveModules = [];
    this.lastScan = 0;
    this.refreshCount = this.lastRefreshMs = this.totalRefreshMs = this.maxRefreshMs = 0;
    this.lastFullRefresh = 0;
    this.healthChecks = this.healthCheckRefreshes = this.fallbackRefreshes = 0;
    this.recentRefreshes = [];
    this.startedAt = 0;
    this.attachedDocuments = this.detachedDocuments = 0;
    this.phases = emptyPhases();
    this.trace.disconnect();
    this.trace = new LifecycleTrace();
    this.trailerCapture.reset();
    this.homeTransition.reset();
    this.diagnosticMode = "normal";
  }
}

export const engine = new ThemeEngine();
