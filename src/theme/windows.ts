import { findSP, Router, afterPatch, createVarMapping } from "@decky/ui";
import { isVerifiedStamp } from "./currentBuild";

type RouteLocation = { pathname?: string };
type RouteHistory = {
  location?: RouteLocation;
  listen?: (callback: (location: RouteLocation) => void) => () => void;
};
type WindowInstance = {
  LocationPathName?: string;
  m_locationPathname?: string;
  m_history?: RouteHistory;
  BrowserWindow?: Window;
  IsGamepadUIWindow?: () => boolean;
  IsGamepadUIOverlayWindow?: () => boolean;
  IsStandaloneKeyboardWindow?: () => boolean;
  IsControllerConfiguratorWindow?: () => boolean;
};
type NavigationTree = {
  m_window?: Window;
  m_ID?: string;
  Root?: { Element?: Element };
};
type NavContext = {
  m_rgGamepadNavigationTrees?: Iterable<NavigationTree>;
  RootWindow?: Window;
};
type Controller = {
  m_rgAllContexts?: Iterable<NavContext>;
  m_ActiveContext?: NavContext;
  m_LastActiveContext?: NavContext;
  GetActiveContext?: () => NavContext | undefined;
};
type Popup = { m_popup?: Window; GetName?: () => string };
type Runtime = {
  SteamUIStore?: {
    MainInstanceUIMode?: number;
    MainInstancUIMode?: number;
    WindowStore?: {
      GamepadUIMainWindowInstance?: WindowInstance;
      SteamUIWindows?: Iterable<WindowInstance>;
      GetWindowInstanceFromWindow?: (win: Window) => WindowInstance | null;
    };
    m_GamepadNavigationManager?: Controller;
    NavigationManager?: Controller;
  };
  FocusNavController?: Controller;
  GamepadNavTree?: { m_context?: { m_controller?: Controller } };
  g_PopupManager?: {
    m_mapPopups?: Map<string, Popup>;
    GetPopups?: () => Iterable<Popup>;
  };
};

function runtime(): Runtime {
  return window as unknown as Runtime;
}

function positiveGamepad(instance: WindowInstance | null | undefined): boolean {
  return !!(
    instance?.IsGamepadUIWindow?.() ||
    instance?.IsGamepadUIOverlayWindow?.() ||
    instance?.IsStandaloneKeyboardWindow?.() ||
    instance?.IsControllerConfiguratorWindow?.()
  );
}

export function gamepadMode(): boolean {
  const store = runtime().SteamUIStore;
  return (store?.MainInstanceUIMode ?? store?.MainInstancUIMode) === 4;
}

function mainGamepadInstance(): WindowInstance | undefined {
  return (
    runtime().SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance ??
    (Router as unknown as { WindowStore?: { GamepadUIMainWindowInstance?: WindowInstance } })
      ?.WindowStore?.GamepadUIMainWindowInstance
  );
}

export function mainGamepadDocument(): Document | undefined {
  try {
    const main = mainGamepadInstance();
    if (main?.BrowserWindow?.document) return main.BrowserWindow.document;
  } catch {
    /* Window may be changing. */
  }
  try {
    return findSP?.()?.document;
  } catch {
    return undefined;
  }
}

/** Branding follows the main window's real route, not retained page DOM. */
export function brandedRoute(path: unknown): boolean {
  return (
    typeof path === "string" &&
    (/^\/library\/home\/?$/.test(path) ||
      /^\/library\/app\/\d+\/?$/.test(path) ||
      /^\/library\/collection\/[^/]+\/\d+\/?$/.test(path))
  );
}

export class RouteBranding {
  private history?: RouteHistory;
  private unlisten?: () => void;
  private doc?: Document;
  private observer?: MutationObserver;

  private mark(path: unknown): void {
    this.doc?.documentElement.toggleAttribute("data-ff-branding", brandedRoute(path));
  }

  sync(doc: Document, enabled: boolean): void {
    try {
      const main = mainGamepadInstance();
      if (!enabled || mainGamepadDocument() !== doc) {
        this.dispose();
        return;
      }
      if (this.doc !== doc || this.history !== main?.m_history) {
        this.dispose();
        this.doc = doc;
        this.history = main?.m_history;
        // History listens synchronously to PUSH/POP/REPLACE in Steam's router.
        // The callback location is authoritative, even before the UI commits.
        const history = this.history;
        const unsubscribe = history?.listen?.((location) => {
          if (this.history === history && this.doc === doc && this.unlisten)
            this.mark(location?.pathname);
        });
        if (typeof unsubscribe === "function") this.unlisten = unsubscribe;
        // Some window wrappers expose route state before their subscription is
        // available. Use the positive actual pathname, never retained Home DOM.
        // Read it on native view changes until history subscription is available.
        if (!this.unlisten && doc.defaultView) {
          this.observer = new doc.defaultView.MutationObserver(() => {
            if (this.doc === doc) this.mark(this.currentPath(doc));
          });
          this.observer.observe(doc.body || doc.documentElement, {
            childList: true,
            subtree: true,
          });
        }
      }
      this.mark(this.currentPath(doc));
    } catch {
      // If a route cannot be established, never overlay native controls.
      this.dispose();
    }
  }

  private currentPath(doc: Document): unknown {
    try {
      const main = mainGamepadInstance();
      return main?.BrowserWindow?.document === doc
        ? (main.m_history?.location?.pathname ?? main.LocationPathName ?? main.m_locationPathname)
        : doc.defaultView?.location.pathname;
    } catch {
      return undefined;
    }
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    try {
      this.unlisten?.();
    } catch {
      /* Native history may have been destroyed. */
    }
    this.unlisten = undefined;
    this.history = undefined;
    this.doc?.documentElement.removeAttribute("data-ff-branding");
    this.doc = undefined;
  }
}

/** Only an authoritative main-window route can rule out a detail page.
 * Empty/unknown route wrappers fall back to verified native DOM structure.
 */
export function detailRoute(path: unknown): boolean | undefined {
  if (typeof path !== "string" || !path.startsWith("/") || path === "/") return undefined;
  return /^\/library\/(?:app\/\d+|collection\/[^/]+\/\d+)\/?$/.test(path);
}

export class DetailRouteScope {
  private history?: RouteHistory;
  private unlisten?: () => void;
  private doc?: Document;
  private callback?: (active: boolean | undefined) => void;
  private last?: boolean;
  private initialized = false;

  sync(doc: Document, callback: (active: boolean | undefined) => void): void {
    try {
      const main = mainGamepadInstance();
      const history = main?.BrowserWindow?.document === doc ? main.m_history : undefined;
      if (this.doc !== doc || this.history !== history || this.callback !== callback) {
        this.dispose();
        this.doc = doc;
        this.history = history;
        this.callback = callback;
        const unsub = history?.listen?.((location) => {
          if (this.doc === doc && this.history === history && this.callback === callback)
            this.notify(detailRoute(location?.pathname));
        });
        if (typeof unsub === "function") this.unlisten = unsub;
      }
      this.notify(
        detailRoute(
          main?.BrowserWindow?.document === doc
            ? (history?.location?.pathname ?? main.LocationPathName ?? main.m_locationPathname)
            : undefined,
        ),
      );
    } catch {
      this.notify(undefined);
    }
  }
  private notify(active: boolean | undefined): void {
    if (this.initialized && this.last === active) return;
    // Never let plugin layout work throw into Steam's route navigation.
    // Retry on the existing keepalive if a native view was mid-replacement.
    try {
      this.callback?.(active);
      this.initialized = true;
      this.last = active;
    } catch {
      this.initialized = false;
    }
  }
  dispose(): void {
    try {
      this.unlisten?.();
    } catch {
      /* destroyed history */
    }
    this.unlisten = undefined;
    this.doc = undefined;
    this.history = undefined;
    this.callback = undefined;
    this.initialized = false;
    this.last = undefined;
  }
}

export type WindowKind =
  "main" | "overlay" | "menu" | "qam" | "notification" | "keyboard" | "controller" | "route";
export type WindowTargets = Map<Document, WindowKind>;

export function popupKind(name: string): WindowKind | undefined {
  if (/desktop/i.test(name)) return undefined;
  if (/^SP(?:$|\s*[_-]?uid\d+(?:_\d+)?$)/i.test(name)) return "main";
  if (/^(MainMenu|SP MainMenu|MainNavMenuContainer)(?:$|[_\s-])/i.test(name)) return "menu";
  if (/^(QuickAccess|SP QuickAccess|QuickAccessNavMenuContainer)(?:$|[_\s-])/i.test(name))
    return "qam";
  if (/^(notificationtoasts|gamepadtoast|sp notification)(?:$|[_\s-])/i.test(name))
    return "notification";
  if (/^(virtualkeyboard|SP Keyboard|SP Virtual Keyboard)(?:$|[_\s-])/i.test(name))
    return "keyboard";
  if (/^SP Controller Configurator/i.test(name)) return "controller";
  return undefined;
}

/** The old document of a navigated browser view is no longer a render target. */
export function isLiveDocument(doc: Document | undefined): doc is Document {
  try {
    const win = doc?.defaultView;
    return !!win && !win.closed && win.document === doc && !!doc.documentElement;
  } catch {
    return false;
  }
}

/** Steam's SharedJSContext is not necessarily the document a player sees. */
export function discoverWindows(): WindowTargets {
  const found: WindowTargets = new Map();
  const add = (doc: Document | undefined, kind: WindowKind): void => {
    try {
      if (isLiveDocument(doc) && !/^SP Desktop/i.test(doc.title)) {
        const titled = popupKind(doc.title);
        if (titled && titled !== "main") found.set(doc, titled);
        else if (!found.has(doc)) found.set(doc, kind);
      }
    } catch {
      /* Closed/cross-origin popup. */
    }
  };
  const classify = (win: Window | undefined, name = ""): void => {
    try {
      const doc = win?.document;
      const kind = popupKind(name) ?? popupKind(doc?.title ?? "");
      if (kind) add(doc, kind);
    } catch {
      /* Cross-origin browser view. */
    }
  };
  add(mainGamepadDocument(), "main");
  const rt = runtime();
  try {
    for (const instance of rt.SteamUIStore?.WindowStore?.SteamUIWindows ?? []) {
      if (!positiveGamepad(instance)) continue;
      add(
        instance.BrowserWindow?.document,
        instance.IsStandaloneKeyboardWindow?.()
          ? "keyboard"
          : instance.IsControllerConfiguratorWindow?.()
            ? "controller"
            : instance.IsGamepadUIOverlayWindow?.()
              ? "overlay"
              : "main",
      );
    }
  } catch {
    /* Potentially closing windows. */
  }
  classify(window);
  try {
    rt.g_PopupManager?.m_mapPopups?.forEach((popup, name) => classify(popup.m_popup, name));
    for (const popup of rt.g_PopupManager?.GetPopups?.() ?? [])
      classify(popup.m_popup, popup.GetName?.());
  } catch {
    /* Popup manager may not be initialized. */
  }
  const controllers = new Set([
    rt.SteamUIStore?.m_GamepadNavigationManager,
    rt.SteamUIStore?.NavigationManager,
    rt.GamepadNavTree?.m_context?.m_controller,
    rt.FocusNavController,
  ]);
  for (const controller of controllers) {
    if (!controller) continue;
    try {
      const contexts = new Set([
        ...(controller.m_rgAllContexts ?? []),
        controller.m_ActiveContext,
        controller.m_LastActiveContext,
        controller.GetActiveContext?.(),
      ]);
      for (const context of contexts) {
        if (!context) continue;
        classify(context.RootWindow);
        for (const tree of context.m_rgGamepadNavigationTrees ?? [])
          classify(tree.Root?.Element?.ownerDocument?.defaultView ?? tree.m_window, tree.m_ID);
      }
    } catch {
      /* One closing context must not prevent discovering the others. */
    }
  }
  return found;
}

type BrowserViewPrototype = {
  GetRenderElement: () => Element | null;
  GetViewWindow: () => Window | null;
  GetBrowserView: () => unknown;
  CreateView: (...args: unknown[]) => unknown;
  DestroyView: () => void;
};

/** Match the browser-view wrapper traced in the verified UI, not window.open. */
function isBrowserViewClass(value: unknown): value is { prototype: BrowserViewPrototype } {
  if (typeof value !== "function") return false;
  try {
    const prototype = value.prototype as BrowserViewPrototype | undefined;
    return (
      !!prototype &&
      ["GetRenderElement", "GetViewWindow", "GetBrowserView", "CreateView", "DestroyView"].every(
        (key) => typeof prototype[key as keyof BrowserViewPrototype] === "function",
      )
    );
  } catch {
    return false;
  }
}

/**
 * Observe the native render target as Valve retrieves it. MainMenu and
 * QuickAccess are browser views created outside the ordinary popup manager.
 * The function result and input routing are never modified.
 */
export function observeBrowserViews(
  stamp: string,
  onDocument: (doc: Document, kind: WindowKind) => void,
): (() => void) | undefined {
  if (
    !isVerifiedStamp(stamp) ||
    typeof createVarMapping !== "function" ||
    typeof afterPatch !== "function"
  )
    return undefined;
  try {
    const candidates = [
      ...new Set([...createVarMapping(isBrowserViewClass).values()].filter(isBrowserViewClass)),
    ];
    if (candidates.length !== 1) return undefined;
    const patch = afterPatch(
      candidates[0]!.prototype,
      "GetRenderElement",
      (_, element: Element | null) => {
        try {
          const doc = element?.ownerDocument;
          const kind = doc && popupKind(doc.title);
          if (doc && kind) onDocument(doc, kind);
        } catch {
          /* Closed view. Preserve Steam's result regardless. */
        }
        return element;
      },
    );
    return () => patch.unpatch();
  } catch {
    return undefined;
  }
}

/** Follow authoritative route events and cheaply recover a replaced or late
 * history wrapper. Raw paths are held only for equality, never reported. */
export class MainRouteObserver {
  private doc?: Document;
  private history?: RouteHistory;
  private listen?: RouteHistory["listen"];
  private release?: () => void;
  private path: unknown;
  private initialized = false;

  constructor(private readonly callback: (path: unknown, changed: boolean) => void) {}

  private notify(path: unknown): void {
    if (this.initialized && this.path === path) return;
    const changed = this.initialized;
    this.path = path;
    this.initialized = true;
    this.callback(path, changed);
  }

  sync(doc: Document): void {
    try {
      const main = mainGamepadInstance();
      if (main?.BrowserWindow?.document !== doc) return;
      const history = main.m_history;
      if (this.doc !== doc || this.history !== history || this.listen !== history?.listen) {
        this.unlisten();
        this.doc = doc;
        this.history = history;
        this.listen = history?.listen;
        this.release = history?.listen?.((location) => {
          if (this.doc === doc && this.history === history) this.notify(location?.pathname);
        });
      }
      this.notify(history?.location?.pathname ?? main.LocationPathName ?? main.m_locationPathname);
    } catch {
      // A changing native window is retried by the bounded health check.
    }
  }

  private unlisten(): void {
    try {
      this.release?.();
    } catch {
      /* Native history was destroyed. */
    }
    this.release = undefined;
  }

  dispose(): void {
    this.unlisten();
    this.doc = undefined;
    this.history = undefined;
    this.listen = undefined;
    this.path = undefined;
    this.initialized = false;
  }
}
