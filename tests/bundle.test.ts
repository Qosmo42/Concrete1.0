import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import React, { act, forwardRef } from "react";
import * as JSXRuntime from "react/jsx-runtime";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

/** Run the actual compiled Decky entrypoint with fixture Steam/Decky APIs. */
test("compiled plugin initializes, renders Home, navigates, disables and unloads", async () => {
  const dom = new JSDOM(
    '<title>SP</title><style>.fWRX0yh9hj0- {background-color:#1b2838;color:#1a9fff}</style><div class="_8QvqF6UdRHA-"><div id="header" class="GamepadMode fWRX0yh9hj0-"></div><div class="hb8I9nrUVgQ-" id="mount"></div></div>',
    { url: "https://steamloopback.host/", pretendToBeVisual: true },
  );
  const shared = new JSDOM("<title>SharedJSContext</title>", {
    url: "https://steamloopback.host/",
  });
  const qam = new JSDOM(
    '<title>QuickAccess_uid1</title><style>.QC-urYkMmYw- {background:#1b2838}</style><div class="QC-urYkMmYw-" id="settings"></div>',
    { url: "https://steamloopback.host/" },
  );
  let menu = new JSDOM(
    '<title>MainMenu_uid7</title><div id="browserview_target"><div class="cTzdmBsj0u8-">Home</div></div>',
    { url: "https://steamloopback.host/" },
  );
  class BrowserView {
    GetRenderElement() {
      return menu.window.document.querySelector("#browserview_target");
    }
    GetViewWindow() {
      return menu.window;
    }
    GetBrowserView() {
      return {};
    }
    CreateView() {}
    DestroyView() {}
  }
  const browserViewOriginal = BrowserView.prototype.GetRenderElement;
  const globals = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  function set(key: string, value: unknown) {
    saved.set(key, globals[key]);
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  }
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  const realDateNow = Date.now;
  let clockOffset = 0;
  let tick: () => void = () => assert.fail("health timer not started");
  Date.now = () => realDateNow() + clockOffset;
  // Exercise the health timer deterministically instead of waiting 30s.
  set("setInterval", (callback: () => void, delay: number) => {
    assert.equal(delay, 2500);
    tick = callback;
    return realSetInterval(callback, 1_000_000);
  });
  // Exercise the automatic fallback without a real twelve-second wait.
  set("setTimeout", (callback: (...args: unknown[]) => void, delay: number, ...args: unknown[]) =>
    realSetTimeout(callback, delay === 12000 ? 80 : delay, ...args),
  );
  set("window", shared.window);
  set("document", shared.window.document);
  set("MutationObserver", dom.window.MutationObserver);
  set("HTMLElement", dom.window.HTMLElement);
  set("IS_REACT_ACT_ENVIRONMENT", true);
  set("SP_REACT", React);
  set("SP_JSX", JSXRuntime);
  const steamWindow = shared.window as unknown as Record<string, unknown>;
  const routeListeners = new Set<(location: { pathname: string }) => void>();
  const history = {
    location: { pathname: "/library/home" },
    listen: (callback: (location: { pathname: string }) => void) => {
      routeListeners.add(callback);
      return () => {
        routeListeners.delete(callback);
      };
    },
  };
  const owner = {
    m_locationPathname: "/library/home",
    BrowserWindow: dom.window,
    m_history: history,
  };
  const navigate = (pathname: string) => {
    history.location = { pathname };
    for (const listener of routeListeners) listener(history.location);
    owner.m_locationPathname = pathname;
  };
  steamWindow.CLSTAMP = "11362878";
  steamWindow.g_PopupManager = {
    m_mapPopups: new Map([["QuickAccess_uid1", { m_popup: qam.window }]]),
  };
  steamWindow.SteamUIStore = {
    MainInstanceUIMode: 4,
    WindowStore: {
      SteamUIWindows: [],
      GamepadUIMainWindowInstance: owner,
      GetWindowInstanceFromWindow: () => ({ IsGamepadUIWindow: () => false }),
    },
  };
  const games = [
    {
      appid: 111,
      display_name: "Ashen Vale",
      rt_last_time_played: 100,
      minutes_playtime_forever: 1440,
      visible_in_game_list: true,
      app_type: 1,
    },
    {
      appid: 222,
      display_name: "Starfall",
      rt_last_time_played: 50,
      minutes_playtime_forever: 0,
      visible_in_game_list: true,
      app_type: 1,
    },
  ];
  steamWindow.appStore = { allApps: games };
  steamWindow.collectionStore = {
    allGamesCollection: { visibleApps: [], allApps: new Set(games) },
    recentAppsCollection: { visibleApps: games },
    localGamesCollection: { visibleApps: games },
    userCollections: [],
    GetCollection: () => null,
    BIsFavorite: () => false,
  };
  let path = "";
  let modalOpened = 0;
  let nativeCloudOpened = 0;
  const panel = (props: { children?: React.ReactNode }) =>
    React.createElement("div", null, props.children);
  const focusable = forwardRef<HTMLDivElement, Record<string, unknown>>((props, ref) => {
    const { onActivate, focusClassName, "flow-children": flow, children, ...forwarded } = props;
    void onActivate;
    void focusClassName;
    void flow;
    return React.createElement("div", { ...forwarded, ref }, children as React.ReactNode);
  });
  const nativeMemo = React.memo(() => {
    const keys = ["HomeTabsActive", "HomeActiveTab"];
    return React.createElement(
      "div",
      { id: "native-home", "data-keys": keys.join() },
      "Native Steam",
    );
  });
  const nativeRender = nativeMemo.type;
  const sliderChanges = new Map<string, (value: number) => void>();
  set("DFL", {
    Focusable: focusable,
    DialogButton: (props: { className?: string; children: React.ReactNode; onClick: () => void }) =>
      React.createElement(
        "button",
        { className: props.className, onClick: props.onClick },
        props.children,
      ),
    getReactInstance: (el: Element) =>
      Object.entries(el).find(([k]) => k.startsWith("__reactFiber"))?.[1],
    ConfirmModal: panel,
    showModal: () => {
      modalOpened++;
    },
    Navigation: {
      Navigate: (next: string) => {
        path = next;
      },
    },
    findSP: () => dom.window,
    createVarMapping: (filter: (candidate: unknown) => boolean) =>
      new Map<string, unknown>(
        [
          ["home", nativeMemo],
          ["browserView", BrowserView],
        ].filter(([, candidate]) => filter(candidate)) as [string, unknown][],
      ),
    afterPatch: (
      target: Record<string, (...args: unknown[]) => unknown>,
      property: string,
      handler: (args: unknown[], result: unknown) => unknown,
    ) => {
      const original = target[property];
      target[property] = function (...args) {
        return handler(args, original.apply(this, args));
      };
      return {
        unpatch: () => {
          target[property] = original;
        },
      };
    },
    gamepadUIClasses: { BasicUiRoot: "stale-root", Content: "stale-content" },
    PanelSection: panel,
    PanelSectionRow: panel,
    ButtonItem: (props: { children: React.ReactNode; onClick: () => void }) =>
      React.createElement("button", { onClick: props.onClick }, props.children),
    DropdownItem: (props: {
      label: string;
      selectedOption: string;
      rgOptions: { data: string; label: string }[];
      onChange: (opt: { data: string }) => void;
    }) =>
      React.createElement(
        "select",
        {
          "aria-label": props.label,
          value: props.selectedOption,
          onChange: (e) => props.onChange({ data: e.target.value }),
        },
        props.rgOptions.map((opt) =>
          React.createElement("option", { key: opt.data, value: opt.data }, opt.label),
        ),
      ),
    SliderField: (props: { label: string; value: number; onChange: (value: number) => void }) => {
      sliderChanges.set(props.label, props.onChange);
      return React.createElement("div", null, props.value);
    },
    ToggleField: (props: { label: string; checked: boolean; onChange: (value: boolean) => void }) =>
      React.createElement(
        "label",
        null,
        props.label,
        React.createElement("input", {
          type: "checkbox",
          checked: props.checked,
          onChange: (e) => props.onChange(e.target.checked),
        }),
      ),
  });
  let patch: ((route: { children: React.ReactNode }) => { children: React.ReactNode }) | undefined;
  let removed = false;
  let standalone: React.ComponentType | undefined;
  let writes = 0;
  let persisted: unknown;
  let diagnostics: any;
  steamWindow.__DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit = {
    connect: () => ({
      _version: 3,
      callable:
        (route: string) =>
        async (...args: unknown[]) => {
          if (route === "get_settings") return {};
          if (route === "save_diagnostics") {
            diagnostics = args[0];
            return "/fixture/compatibility.json";
          }
          if (route === "save_settings") {
            writes++;
            persisted = args[0];
            return true;
          }
          return "";
        },
      routerHook: {
        addPatch: (_: string, p: typeof patch) => {
          patch = p;
          return p;
        },
        addRoute: (_: string, component: React.ComponentType) => {
          standalone = component;
        },
        removeRoute: () => {
          standalone = undefined;
        },
        removePatch: () => {
          removed = true;
        },
      },
      toaster: { toast: () => ({}) },
    }),
  };
  const { createRoot } = await import("react-dom/client");
  const { createPortal } = await import("react-dom");
  set("SP_REACTDOM", { createRoot, createPortal });
  steamWindow.SP_REACTDOM = { createRoot, createPortal };
  const mount = createRoot(dom.window.document.querySelector("#mount")!);
  const settingsRoot = createRoot(qam.window.document.querySelector("#settings")!);
  let plugin: { content: React.ReactNode; onDismount: () => void } | undefined;
  try {
    const { default: factory } = await import(pathToFileURL(resolve("dist/index.js")).href);
    await act(async () => {
      plugin = factory();
      await Promise.resolve();
    });
    assert.equal(patch, undefined);
    assert.equal(standalone, undefined);
    assert.notEqual(BrowserView.prototype.GetRenderElement, browserViewOriginal);
    assert.equal(menu.window.document.getElementById("frosted-fluorite-styles"), null);
    const nativeTarget = new BrowserView().GetRenderElement();
    assert.equal(nativeTarget, menu.window.document.querySelector("#browserview_target"));
    await new Promise((resolve) => realSetTimeout(resolve, 20));
    assert.equal(menu.window.document.documentElement.getAttribute("data-ff-window"), "menu");
    assert.ok(menu.window.document.getElementById("frosted-fluorite-styles"));
    assert.ok(qam.window.document.getElementById("frosted-fluorite-styles"));
    // Simulate a browser view navigating its window to a replacement document.
    // The native render hook must style the new document and release the old one.
    const oldMenu = menu;
    const oldDoc = oldMenu.window.document;
    menu = new JSDOM('<title>MainMenu_uid8</title><div id="browserview_target">Home</div>', {
      url: "https://steamloopback.host/",
    });
    Object.defineProperty(oldDoc, "defaultView", { value: menu.window, configurable: true });
    try {
      assert.equal(
        new BrowserView().GetRenderElement(),
        menu.window.document.querySelector("#browserview_target"),
      );
      await new Promise((resolve) => realSetTimeout(resolve, 30));
      assert.ok(menu.window.document.getElementById("frosted-fluorite-styles"));
      assert.equal(oldDoc.getElementById("frosted-fluorite-styles"), null);
      assert.equal(oldDoc.documentElement.hasAttribute("data-frosted-fluorite"), false);
    } finally {
      delete (oldDoc as unknown as Record<string, unknown>).defaultView;
      oldMenu.window.close();
    }
    assert.equal(shared.window.document.getElementById("frosted-fluorite-styles"), null);
    const branded = () => dom.window.document.documentElement.hasAttribute("data-ff-branding");
    assert.equal(branded(), true);
    assert.equal(routeListeners.size, 3);
    // Leave retained Home DOM in place: route, not mounted page, controls branding.
    for (const route of [
      "/library",
      "/search",
      "/browser/",
      "/settings/home",
      "/library/downloads",
      "/library/collection/favorites",
      "/library/app/111/achievements",
      "/unknown",
    ]) {
      navigate(route);
      assert.equal(branded(), false, route);
      assert.equal(qam.window.document.documentElement.hasAttribute("data-ff-branding"), false);
      assert.equal(menu.window.document.documentElement.hasAttribute("data-ff-branding"), false);
    }
    for (const route of [
      "/library/app/111",
      "/library/collection/favorites/111",
      "/library/home",
    ]) {
      navigate(route);
      assert.equal(branded(), true, route);
    }
    const artHandoff = () =>
      dom.window.document.documentElement.getAttribute("data-ff-art-route-handoff");
    assert.equal(artHandoff(), "home");
    navigate("/library/app/111");
    assert.equal(artHandoff(), "game-detail");
    navigate("/library/home");
    assert.equal(artHandoff(), "home");
    navigate("/search");
    assert.equal(artHandoff(), null);
    navigate("/library/home");
    assert.equal(artHandoff(), null);
    assert.equal(
      qam.window.document.documentElement.hasAttribute("data-ff-art-route-handoff"),
      false,
    );
    assert.equal(
      menu.window.document.documentElement.hasAttribute("data-ff-art-route-handoff"),
      false,
    );
    assert.equal(routeListeners.size, 3);
    const nativeRule = dom.window.document.styleSheets[0]!.cssRules[0] as CSSStyleRule;
    assert.doesNotMatch(
      nativeRule.style.getPropertyValue("background-color"),
      /^(?:#1b2838|rgb\(27, 40, 56\))$/,
    );
    // Reproduce registration without a route callback, as in the user's log.
    await act(async () => {
      settingsRoot.render(plugin!.content);
      await new Promise((resolve) => realSetTimeout(resolve, 150));
    });
    const clickSetting = (label: string) => {
      const buttons = qam.window.document.querySelectorAll<HTMLButtonElement>("#settings button");
      const button = [...buttons].find((candidate) => candidate.textContent === label);
      button!.click();
    };
    const enableToggle = () =>
      qam.window.document.querySelector<HTMLInputElement>("#settings input[type=checkbox]")!;
    const initialColor = nativeRule.style.getPropertyValue("background-color");
    await act(async () => {
      clickSetting("Glass and colors");
    });
    await act(async () => {
      sliderChanges.get("Color tint")!(35);
      sliderChanges.get("Color tint")!(10);
    });
    assert.equal(nativeRule.style.getPropertyValue("background-color"), initialColor);
    // Leaving the preferences page triggers a document registration refresh.
    // It must not apply the pending slider value before its debounce settles.
    await act(async () => {
      clickSetting("Back to Frosted Fluorite");
    });
    assert.equal(nativeRule.style.getPropertyValue("background-color"), initialColor);
    await act(async () => {
      await new Promise((resolve) => realSetTimeout(resolve, 200));
    });
    assert.notEqual(nativeRule.style.getPropertyValue("background-color"), initialColor);
    // Disable while a slider change is pending; no late timer may reapply CSS.
    await act(async () => {
      clickSetting("Glass and colors");
    });
    await act(async () => {
      sliderChanges.get("Color tint")!(65);
      clickSetting("Back to Frosted Fluorite");
    });
    await act(async () => {
      enableToggle().click();
    });
    assert.equal(dom.window.document.getElementById("frosted-fluorite-styles"), null);
    await act(async () => {
      await new Promise((resolve) => realSetTimeout(resolve, 200));
    });
    assert.equal(dom.window.document.getElementById("frosted-fluorite-styles"), null);
    await act(async () => {
      enableToggle().click();
    });
    assert.equal(nativeRule.style.getPropertyValue("background-color"), initialColor);
    // Reopen the browser view as before disabling the theme.
    new BrowserView().GetRenderElement();
    await new Promise((resolve) => realSetTimeout(resolve, 20));
    assert.equal(nativeMemo.type, nativeRender);
    assert.equal(removed, false);
    await act(async () => {
      mount.render(React.createElement(nativeMemo));
    });
    assert.ok(dom.window.document.getElementById("native-home"));
    // Mirror the verified native structure: forwardRef ActionRow, native sibling CloudStatus,
    // and native onActivate callback. Use actual React fibers, not a handmade DOM badge.
    const NativeFocusable = (props: {
      className: string;
      focusable?: boolean;
      onActivate?: () => void;
      children?: React.ReactNode;
    }) => React.createElement("div", { className: props.className }, props.children);
    const Row = React.forwardRef<HTMLDivElement, { warning: boolean }>((props, ref) => {
      const signature = { bShowStreamingSelector: true, statusPanelType: 1 };
      return React.createElement(
        "div",
        { className: "wQlggxDDlMM-", ref, "data-signature": JSON.stringify(signature) },
        React.createElement("div", { key: "play" }, "Play"),
        React.createElement("div", { key: "stats" }, "Last played"),
        React.createElement(
          "div",
          { key: "controls", className: "XsaXvMN2zqk-" },
          React.createElement("button", { key: "controller" }, "Controller"),
          React.createElement("button", { key: "settings" }, "Settings"),
        ),
      );
    });
    class Detail extends React.Component<{ warning: boolean }> {
      render() {
        return React.createElement(
          "div",
          { className: "aqfOaplliDM-" },
          React.createElement(
            "div",
            { className: "tBc3IiNaaho-" },
            React.createElement("div", { className: "i9KcRmbfbvg-" }),
          ),
          React.createElement(
            "div",
            { className: "tDK2Pg6-zpk-" },
            React.createElement(
              "div",
              { className: "FxbXgQP6ze4-" },
              React.createElement(
                "div",
                { className: "XzQVNZx-stM-" },
                React.createElement(Row, { warning: this.props.warning }),
              ),
              React.createElement(
                NativeFocusable,
                {
                  className: "_705czaYU-Ik-",
                  focusable: this.props.warning,
                  onActivate: () => nativeCloudOpened++,
                },
                this.props.warning ? "Steam Cloud: conflict" : "Steam Cloud: up to date",
              ),
            ),
          ),
        );
      }
    }
    const originalRowRender = Row.render;
    await act(async () => {
      navigate("/library/app/123");
      mount.render(React.createElement(Detail, { warning: false }));
    });
    await act(async () => {
      await new Promise((resolve) => realSetTimeout(resolve, 300));
    });
    const cloudButton = () =>
      dom.window.document.querySelector<HTMLButtonElement>(".XsaXvMN2zqk- button.ff-cloud-button");
    assert.ok(cloudButton(), "real button inside controller/settings row");
    assert.equal(cloudButton()?.textContent, "Steam Cloud: up to date");
    assert.ok(dom.window.document.querySelector("[data-ff-cloud-source]"));
    await act(async () => {
      cloudButton()!.click();
    });
    assert.equal(modalOpened, 1);
    await act(async () => {
      mount.render(React.createElement(Detail, { warning: true }));
    });
    await act(async () => {
      await new Promise((resolve) => realSetTimeout(resolve, 150));
    });
    assert.equal(cloudButton()?.textContent, "Steam Cloud: conflict");
    await act(async () => {
      cloudButton()!.click();
    });
    assert.equal(nativeCloudOpened, 1);
    // Leaving a detail route retires the native React patch immediately,
    // even if Steam intentionally retains the page DOM for a transition.
    await act(async () => {
      navigate("/library/home");
    });
    assert.equal(Row.render, originalRowRender);
    assert.equal(cloudButton(), null);
    assert.equal(dom.window.document.querySelector("[data-ff-cloud-source]"), null);
    await act(async () => {
      navigate("/library/app/123");
      await new Promise((resolve) => realSetTimeout(resolve, 50));
    });
    assert.ok(cloudButton(), "returning to the detail route reattaches the native control");

    const checkbox = () =>
      qam.window.document.querySelector<HTMLInputElement>("#settings input[type=checkbox]")!;
    assert.equal(path, "");
    await act(async () => {
      checkbox().click();
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    assert.equal(dom.window.document.querySelector(".ff-home"), null);
    assert.equal(cloudButton(), null);
    assert.equal(dom.window.document.querySelector("[data-ff-cloud-source]"), null);
    assert.equal(dom.window.document.getElementById("frosted-fluorite-styles"), null);
    assert.equal(qam.window.document.getElementById("frosted-fluorite-styles"), null);
    assert.equal(menu.window.document.getElementById("frosted-fluorite-styles"), null);
    assert.equal(BrowserView.prototype.GetRenderElement, browserViewOriginal);
    assert.equal(branded(), false);
    assert.equal(artHandoff(), null);
    assert.equal(routeListeners.size, 0);
    navigate("/library/home");
    assert.equal(branded(), false);
    assert.match(
      nativeRule.style.getPropertyValue("background-color"),
      /^(?:#1b2838|rgb\(27, 40, 56\))$/,
    );
    // The actual Reset to defaults UI must save the maintainer's exact
    // preset, rather than only applying a subset of its visual options.
    const reset = (label: string) =>
      [...qam.window.document.querySelectorAll<HTMLButtonElement>("#settings button")].find(
        (button) => button.textContent === label,
      )!;
    await act(async () => {
      reset("Reset to defaults").click();
    });
    await act(async () => {
      reset("Confirm reset appearance").click();
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    assert.deepEqual(
      persisted,
      JSON.parse(
        readFileSync(new URL("./fixtures/approved-defaults.json", import.meta.url), "utf8"),
      ),
    );
    assert.equal(checkbox().checked, true);
    await act(async () => {
      reset("Advanced and compatibility").click();
    });
    await act(async () => {
      reset("Save compatibility report").click();
      await Promise.resolve();
    });
    assert.equal(diagnostics.version, "0.5.25");
    assert.ok(diagnostics.targets.every((target: any) => target.domElements > 0));
    assert.ok(diagnostics.targets.every((target: any) => target.themeCssChars > 0));
    assert.equal(diagnostics.documents, 2); // Menu has not reopened since reset.
    const homeLayout = diagnostics.targets.find((target: any) => target.kind === "main").homeLayout;
    assert.ok(homeLayout.structureScans >= 1);
    assert.ok(homeLayout.skippedBatches <= homeLayout.mutationBatches);
    assert.ok(diagnostics.runtime.enabledRefreshes > 0);
    assert.ok(diagnostics.runtime.maxRefreshMs >= diagnostics.runtime.lastRefreshMs);
    assert.ok(diagnostics.runtime.recentSamples <= 32);
    assert.ok(diagnostics.runtime.phases.roleResolution.calls > 0);
    assert.ok(diagnostics.runtime.phases.paletteSync.calls > 0);
    assert.ok(diagnostics.runtime.attachedDocuments >= diagnostics.documents);
    assert.ok(diagnostics.runtime.detachedDocuments >= 1);
    assert.equal(diagnostics.appearance.animationMs, persisted.animation);
    assert.ok(Number.isFinite(Date.parse(diagnostics.capturedAt)));
    assert.ok(
      diagnostics.targets.every((target: any) => target.palette.edits === target.paletteEdits),
    );
    assert.equal(diagnostics.diagnosticMode, "normal");
    assert.ok(diagnostics.lifecycle.counts["css-write"] > 0);
    assert.ok(diagnostics.lifecycle.counts["palette-write"] > 0);
    const saveReport = async () => {
      await act(async () => {
        reset("Save compatibility report").click();
        await Promise.resolve();
      });
      return diagnostics.runtime;
    };
    await new Promise((resolve) => realSetTimeout(resolve, 25));
    const idle = await saveReport();
    tick();
    tick();
    tick();
    const afterIdle = await saveReport();
    assert.equal(afterIdle.healthChecks, idle.healthChecks + 3);
    assert.equal(afterIdle.enabledRefreshes, idle.enabledRefreshes);
    assert.equal(afterIdle.phases.roleResolution.calls, idle.phases.roleResolution.calls);
    assert.equal(afterIdle.phases.paletteSync.calls, idle.phases.paletteSync.calls);

    // A missed popup event still triggers a full refresh on the old cadence.
    const keyboard = new JSDOM("<title>SP Keyboard_uid2</title>", {
      url: "https://steamloopback.host/",
    });
    const popupManager = steamWindow.g_PopupManager as { m_mapPopups: Map<string, unknown> };
    const popups = popupManager.m_mapPopups;
    try {
      popups.set("SP Keyboard_uid2", { m_popup: keyboard.window });
      tick();
      assert.ok(keyboard.window.document.getElementById("frosted-fluorite-styles"));
      popups.delete("SP Keyboard_uid2");
      tick();
      assert.equal(keyboard.window.document.getElementById("frosted-fluorite-styles"), null);
    } finally {
      popups.delete("SP Keyboard_uid2");
      keyboard.window.close();
    }

    // New stylesheet and lost-owned-style events recover without the timer.
    const extra = dom.window.document.createElement("style");
    extra.textContent = ".abcdefghijk- {color:#1a9fff}";
    dom.window.document.head.append(extra);
    const extraRule = extra.sheet!.cssRules[0] as CSSStyleRule;
    const originalExtraColor = extraRule.style.getPropertyValue("color");
    await new Promise((resolve) => realSetTimeout(resolve, 200));
    assert.notEqual(extraRule.style.getPropertyValue("color"), originalExtraColor);
    const ownedStyle = dom.window.document.getElementById("frosted-fluorite-styles")!;
    ownedStyle.remove();
    await new Promise((resolve) => realSetTimeout(resolve, 25));
    assert.equal(dom.window.document.getElementById("frosted-fluorite-styles"), ownedStyle);
    extra.remove();
    await new Promise((resolve) => realSetTimeout(resolve, 200));
    assert.equal(extraRule.style.getPropertyValue("color"), originalExtraColor);

    // Route events drive validation even with the safety net inactive.
    const beforeRoute = await saveReport();
    navigate("/library/search");
    await new Promise((resolve) => realSetTimeout(resolve, 25));
    assert.ok((await saveReport()).enabledRefreshes > beforeRoute.enabledRefreshes);
    navigate("/library/home");
    await new Promise((resolve) => realSetTimeout(resolve, 25));
    const beforeFallback = await saveReport();
    clockOffset += 31_000;
    tick();
    const afterFallback = await saveReport();
    assert.equal(afterFallback.fallbackRefreshes, beforeFallback.fallbackRefreshes + 1);
    assert.equal(afterFallback.enabledRefreshes, beforeFallback.enabledRefreshes + 1);

    const settingsSnapshot = JSON.stringify(persisted);
    const mode = qam.window.document.querySelector<HTMLSelectElement>(
      "select[aria-label='Diagnostic mode']",
    )!;
    async function chooseMode(value: string) {
      await act(async () => {
        mode.value = value;
        mode.dispatchEvent(new qam.window.Event("change", { bubbles: true }));
      });
      await act(async () => {
        reset("Save compatibility report").click();
        await Promise.resolve();
      });
      assert.equal(diagnostics.diagnosticMode, value);
    }
    await chooseMode("no-palette");
    assert.ok(diagnostics.targets.every((target: any) => target.paletteEdits === 0));
    assert.ok(dom.window.document.getElementById("frosted-fluorite-styles"));
    assert.match(
      nativeRule.style.getPropertyValue("background-color"),
      /^(?:#1b2838|rgb\(27, 40, 56\))$/,
    );
    await chooseMode("no-global-watchers");
    assert.ok(diagnostics.targets.every((target: any) => !target.powerWatcher));
    assert.ok(diagnostics.targets.some((target: any) => target.paletteEdits > 0));
    await chooseMode("fast-keepalive");
    const fast = diagnostics.runtime.enabledRefreshes;
    tick();
    assert.equal((await saveReport()).enabledRefreshes, fast + 1);
    await chooseMode("no-keepalive");
    const paused = diagnostics.runtime.enabledRefreshes;
    tick();
    assert.equal((await saveReport()).enabledRefreshes, paused);
    const initialCss = dom.window.document.getElementById("frosted-fluorite-styles")!.textContent;
    await chooseMode("legacy-frost");
    const legacyCss = dom.window.document.getElementById("frosted-fluorite-styles")!.textContent;
    assert.notEqual(legacyCss, initialCss);
    assert.match(legacyCss!, /backdrop-filter:.*saturate/);
    await chooseMode("visible-scrims");
    const visibleCss = dom.window.document.getElementById("frosted-fluorite-styles")!.textContent;
    assert.notEqual(visibleCss, initialCss);
    assert.ok(diagnostics.targets.some((target: any) => target.paletteEdits > 0));
    await chooseMode("overlay-only");
    assert.notEqual(
      dom.window.document.getElementById("frosted-fluorite-styles")!.textContent,
      visibleCss,
    );
    await chooseMode("no-backdrops");
    assert.notEqual(
      dom.window.document.getElementById("frosted-fluorite-styles")!.textContent,
      initialCss,
    );
    const noBackdropCss =
      dom.window.document.getElementById("frosted-fluorite-styles")!.textContent!;
    await chooseMode("content-frost");
    const contentCss = dom.window.document.getElementById("frosted-fluorite-styles")!.textContent!;
    assert.ok(contentCss.startsWith(noBackdropCss));
    assert.match(contentCss.slice(noBackdropCss.length), /#Main.*filter:blur/s);
    assert.ok(diagnostics.targets.some((target: any) => target.paletteEdits > 0));
    await chooseMode("normal");
    assert.equal(
      dom.window.document.getElementById("frosted-fluorite-styles")!.textContent,
      initialCss,
    );
    assert.ok(diagnostics.targets.some((target: any) => target.powerWatcher));
    await chooseMode("static-css");
    assert.equal(
      dom.window.document.getElementById("frosted-fluorite-styles")!.textContent,
      initialCss,
    );
    assert.equal(routeListeners.size, 0, "static CSS removes automatic route watchers");
    assert.ok(
      diagnostics.targets.every(
        (target: any) =>
          !target.homeLayout &&
          !target.detailLayout &&
          !target.powerWatcher &&
          target.paletteEdits === 0,
      ),
    );
    const staticRefreshes = diagnostics.runtime.enabledRefreshes;
    navigate("/library/app/7654321");
    navigate("/library/home");
    tick();
    await new Promise((resolve) => realSetTimeout(resolve, 30));
    assert.equal((await saveReport()).enabledRefreshes, staticRefreshes);
    await chooseMode("normal");
    assert.ok(diagnostics.targets.some((target: any) => target.homeLayout));
    assert.ok(diagnostics.targets.some((target: any) => target.paletteEdits > 0));
    assert.equal(JSON.stringify(persisted), settingsSnapshot);
    await act(async () => {
      reset("Start Home transition capture").click();
    });
    assert.equal(routeListeners.size, 4);
    navigate("/library/app/7654321");
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    navigate("/library/home");
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    await act(async () => {
      reset("Back to Frosted Fluorite").click();
    });
    await act(async () => {
      checkbox().click();
    });
    assert.equal(routeListeners.size, 1, "capture survives disabling theme");
    navigate("/library/app/7654321");
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    navigate("/library/home");
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    await act(async () => {
      reset("Advanced and compatibility").click();
    });
    await act(async () => {
      reset("Save Home transition capture").click();
      await Promise.resolve();
    });
    assert.equal(diagnostics.diagnostic, "Home return and detail geometry");
    assert.ok(diagnostics.events.some((event: any) => event.event === "route" && event.enabled));
    assert.ok(diagnostics.events.some((event: any) => event.event === "route" && !event.enabled));
    assert.ok(diagnostics.events.some((event: any) => event.event === "frame"));
    assert.ok(diagnostics.events.some((event: any) => event.event === "detail"));
    assert.doesNotMatch(JSON.stringify(diagnostics), /7654321/);
    assert.equal(routeListeners.size, 0, "capture unsubscribes on save");
    await act(async () => {
      mount.unmount();
      settingsRoot.unmount();
      plugin!.onDismount();
    });
    plugin = undefined;
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(removed, false);
    assert.ok(writes >= 1);
  } finally {
    if (plugin) {
      await act(async () => {
        mount.unmount();
        settingsRoot.unmount();
        plugin!.onDismount();
      });
    }
    Date.now = realDateNow;
    dom.window.close();
    shared.window.close();
    qam.window.close();
    menu.window.close();
    for (const [key, value] of saved) {
      if (value === undefined) delete globals[key];
      else Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
  }
});
