import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { watchHome, watchPowerMenu, watchDetails } from "../src/theme/layout";
import { resolveRoles } from "../src/theme/discovery";
import { nativeCss } from "../src/theme/styles";
import { normalizeSettings } from "../src/settings";
import { detailAndLaunchCss } from "../src/theme/surfaces";

const nativeHome = (id: string, native = false) =>
  `<div id="${id}" class="TDMpZDgcBTU-${native ? " BigArtMode" : ""}"><div class="DaA-L7ruhkI-"><div class="Q6pMVWlnU08-"><div class="l3JGrIrMK00-"></div></div><div class="tnXUD5b4-eI-"><div class="zlF-Nsad4p4-"><div class="k18sWxCDbgs-">What's New</div></div></div></div></div>`;
test("Big Art applies only to the actual Home sibling structure; game page and native state survive", async () => {
  const dom = new JSDOM("<main></main>");
  const doc = dom.window.document;
  const roles = resolveRoles({}, "11347972");
  const stop = watchHome(doc, roles);
  doc.querySelector("main")!.innerHTML =
    nativeHome("home") +
    nativeHome("native", true) +
    '<div id="game" class="aqfOaplliDM- TDMpZDgcBTU-"><div class="DaA-L7ruhkI-"><div class="l3JGrIrMK00-"></div></div></div>';
  await Promise.resolve();
  assert.ok(doc.querySelector("#home.BigArtMode[data-ff-native-home]"));
  assert.equal(doc.querySelector("#game.BigArtMode"), null);
  assert.equal(doc.querySelector("#game[data-ff-native-home]"), null);
  doc.querySelector("#home")!.classList.remove("BigArtMode");
  await Promise.resolve();
  assert.ok(doc.querySelector("#home.BigArtMode"));
  stop();
  assert.equal(doc.querySelector("#home.BigArtMode"), null);
  assert.ok(doc.querySelector("#native.BigArtMode"));
  assert.equal(doc.querySelector("[data-ff-native-home]"), null);
  dom.window.close();
});

test("both feed modes and migrated inline mode leave detail geometry byte-identical and Home-only selectors cannot match detail nodes", () => {
  const roles = resolveRoles({}, "11347972");
  const detail = detailAndLaunchCss(normalizeSettings({}), roles);
  const doc = new JSDOM(
    nativeHome("home") +
      '<div class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-"></div></div><div class="tDK2Pg6-zpk-"><div class="FxbXgQP6ze4-"><div class="XzQVNZx-stM-"></div></div></div><div class="tnXUD5b4-eI-"><div class="k18sWxCDbgs-"></div></div></div>',
  ).window.document;
  doc.querySelector("#home")!.setAttribute("data-ff-native-home", "");
  const modes = ["page", "inline", "hidden"].map((feed) => {
    const settings = normalizeSettings({ feed });
    assert.equal(detailAndLaunchCss(settings, roles), detail);
    return nativeCss(settings, roles);
  });
  assert.equal(modes[0], modes[1]);
  assert.notEqual(modes[1], modes[2]);
  // The game details also contain a tabbed page. Every home geometry selector
  // requires the marked native Home root and direct scroll section.
  for (const css of modes) {
    for (const rule of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      const selector = rule[1]!.trim();
      if (
        !selector.startsWith("html") ||
        !selector.includes("[data-ff-native-home]") ||
        selector.includes("::") ||
        selector.includes("gpfocus") ||
        selector.includes("@")
      )
        continue;
      assert.ok(
        ![...doc.querySelectorAll(selector)].some((el) => el.closest(".aqfOaplliDM-")),
        selector,
      );
    }
  }
});

test("Power detection follows Steam localization, ignores other context menus, and removes markers", async () => {
  const markup = (id: string, title: string) =>
    `<div class="BasicUIContextMenu" id="${id}"><div class="q3pFgCOI2yI-">${title}</div><div class="MTKb4J7AMgY-"><div class="OFr-eEHnljA-"><div class="O19fZ13-A5w-">Sleep</div></div></div></div>`;
  const dom = new JSDOM(
    markup("power", "Energie") + markup("options", "Options") + '<div id="clock">10:00</div>',
  );
  const doc = dom.window.document;
  let localizations = 0;
  const stop = watchPowerMenu(doc, resolveRoles({}, "11347972"), () => {
    localizations++;
    return "Energie";
  });
  doc.querySelector("#clock")!.firstChild!.nodeValue = "10:01";
  await Promise.resolve();
  assert.equal(localizations, 1, "Unrelated character data must not rescan the menus");
  doc.querySelector("#clock")!.append(doc.createElement("span"));
  await Promise.resolve();
  assert.equal(localizations, 1, "Unrelated child changes must not rescan the menus");
  assert.equal(doc.querySelector("[data-ff-power-menu]")?.id, "power");
  doc.querySelector("#power .q3pFgCOI2yI-")!.firstChild!.nodeValue = "Other";
  await Promise.resolve();
  assert.equal(doc.querySelector("[data-ff-power-menu]"), null);
  doc.querySelector("#options .q3pFgCOI2yI-")!.textContent = "Energie";
  await Promise.resolve();
  assert.equal(doc.querySelector("[data-ff-power-menu]")?.id, "options");
  const old = doc.querySelector("#options")!;
  old.remove();
  await Promise.resolve();
  assert.equal(old.hasAttribute("data-ff-power-menu"), false);
  const wrapper = doc.createElement("div");
  wrapper.innerHTML = markup("replacement", "Energie");
  doc.body.append(wrapper);
  await Promise.resolve();
  assert.equal(doc.querySelector("[data-ff-power-menu]")?.id, "replacement");
  assert.equal(stop.report().skipped, 2);
  stop();
  assert.equal(doc.querySelector("[data-ff-power-menu]"), null);
  dom.window.close();
});

test("detail layout observes only independent controls, never moving artwork, and retires on route exit", async () => {
  const dom = new JSDOM("<main></main>", { pretendToBeVisual: true });
  const doc = dom.window.document;
  const targets = new Set<Element>();
  let callback: () => void = () => {};
  let disconnected = false;
  class ResizeObserverFixture {
    constructor(cb: () => void) {
      callback = cb;
    }
    observe(el: Element) {
      targets.add(el);
    }
    unobserve(el: Element) {
      targets.delete(el);
    }
    disconnect() {
      disconnected = true;
      targets.clear();
    }
  }
  Object.defineProperty(dom.window, "ResizeObserver", { value: ResizeObserverFixture });
  const roots: HTMLElement[][] = [];
  const layout = watchDetails(doc, resolveRoles({}, "11347972"), (next) => roots.push([...next]));
  const main = doc.querySelector("main")!;
  layout.setRoute(false);
  main.innerHTML =
    '<div id="inner" class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div id="art" class="i9KcRmbfbvg-"></div></div><div id="overview" class="tDK2Pg6-zpk-"><div class="FxbXgQP6ze4-"><div id="dock" class="XzQVNZx-stM-"></div><div id="cloud" class="_705czaYU-Ik-"></div></div></div></div>';
  await Promise.resolve();
  assert.equal(layout.report().structureScans, 0);
  const inner = doc.querySelector<HTMLElement>("#inner")!;
  const art = doc.querySelector<HTMLElement>("#art")!;
  const overview = doc.querySelector<HTMLElement>("#overview")!;
  const dock = doc.querySelector<HTMLElement>("#dock")!;
  const cloud = doc.querySelector<HTMLElement>("#cloud")!;
  let shift = 500;
  let dockHeight = 80;
  let cloudHeight = 0;
  Object.defineProperty(art, "offsetTop", { get: () => 40 });
  Object.defineProperty(art, "offsetHeight", {
    get: () => {
      throw Error("must not read hero height");
    },
  });
  Object.defineProperty(overview, "offsetTop", { get: () => shift });
  Object.defineProperty(dock, "offsetTop", { get: () => shift });
  Object.defineProperty(dock, "offsetHeight", { get: () => dockHeight });
  Object.defineProperty(cloud, "offsetTop", { get: () => shift + dockHeight });
  Object.defineProperty(cloud, "offsetHeight", { get: () => cloudHeight });
  for (const element of [inner, art, overview, dock, cloud])
    element.getBoundingClientRect = () => {
      throw Error("must not read transient viewport rectangles");
    };
  layout.setRoute(true);
  assert.deepEqual(targets, new Set([dock, cloud]));
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "80px");
  assert.equal(inner.style.getPropertyValue("--ff-detail-art-top"), "40px");
  // An initially empty wrapper must detect the later HLTB row. Its height
  // clears the logo, but the controls (and thus artwork) stay unchanged.
  const hltb = doc.createElement("div");
  hltb.id = "hltb-for-deck";
  let hltbHeight = 0;
  Object.defineProperty(hltb, "offsetHeight", { get: () => hltbHeight });
  inner.insertBefore(hltb, overview);
  await Promise.resolve();
  assert.deepEqual(targets, new Set([dock, cloud, hltb]));
  const row = doc.createElement("div");
  row.className = "hltb-info";
  let rowHeight = 59;
  Object.defineProperty(row, "offsetHeight", { get: () => rowHeight });
  hltb.append(row);
  await Promise.resolve();
  assert.deepEqual(targets, new Set([dock, cloud, hltb, row]));
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "80px");
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "65px");
  rowHeight = 86;
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "80px");
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "92px");
  // The next game opens while HLTB is hidden and its layout preference is
  // hydrating. Keep the observed clearance even before stats are visible.
  layout.setRoute(false);
  rowHeight = 0;
  row.className = "hltb-info-absolute";
  hltb.style.display = "none";
  layout.setRoute(true);
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "92px");
  row.className = "hltb-info";
  await Promise.resolve();
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "92px");
  rowHeight = 86;
  hltb.style.display = "block";
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "92px");
  // Unstyled/unknown in-flow fallback still reserves actual space, rather
  // than letting the additional controls disappear below the screen.
  hltbHeight = 92;
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "172px");
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "0px");
  hltbHeight = 0;
  rowHeight = 0;
  row.classList.add("hltb-info-clean");
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "80px");
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "0px");
  hltb.remove();
  await Promise.resolve();
  assert.deepEqual(targets, new Set([dock, cloud]));
  const updates = layout.report().layoutUpdates;
  for (let i = 0; i < 100; i++) {
    shift += 3;
    callback();
  }
  assert.equal(
    layout.report().layoutUpdates,
    updates,
    "native page movement cannot feed back into sizing",
  );
  cloudHeight = 24;
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "104px");
  dockHeight = 100;
  callback();
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "124px");
  const replacement = doc.createElement("div");
  replacement.className = dock.className;
  Object.defineProperty(replacement, "offsetTop", { get: () => shift });
  Object.defineProperty(replacement, "offsetHeight", { get: () => dockHeight });
  dock.replaceWith(replacement);
  await Promise.resolve();
  assert.deepEqual(targets, new Set([replacement, cloud]));
  // Authoritative Home route must tear down even if Steam retains the page.
  layout.setRoute(false);
  assert.equal(targets.size, 0);
  assert.equal(inner.style.getPropertyValue("--ff-detail-controls-height"), "");
  assert.equal(inner.style.getPropertyValue("--ff-detail-hltb-height"), "");
  assert.equal(roots.at(-1)?.length, 0);
  const scans = layout.report().structureScans;
  main.appendChild(doc.createElement("div"));
  await Promise.resolve();
  assert.equal(layout.report().structureScans, scans);
  layout.setRoute(true);
  assert.equal(targets.size, 2);
  main.replaceChildren();
  await Promise.resolve();
  assert.equal(targets.size, 0);
  assert.equal(roots.at(-1)?.length, 0);
  layout.dispose();
  assert.equal(disconnected, true);
  dom.window.close();
});

test("replaced Home roots stop observing detached elements and restore native Big Art state", async () => {
  const dom = new JSDOM("<main></main>");
  const doc = dom.window.document;
  const main = doc.querySelector("main")!;
  const query = doc.querySelectorAll.bind(doc);
  let scans = 0;
  doc.querySelectorAll = ((selector: string) => {
    scans++;
    return query(selector);
  }) as typeof doc.querySelectorAll;
  const settle = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const stop = watchHome(doc, resolveRoles({}, "11347972"));
  try {
    for (let i = 0; i < 25; i++) {
      main.innerHTML = nativeHome("home");
      await settle();
      const root = main.firstElementChild!;
      assert.ok(root.classList.contains("BigArtMode"));
      root.classList.remove("BigArtMode");
      await settle();
      assert.ok(root.classList.contains("BigArtMode"));
      root.remove();
      await settle();
      assert.equal(root.classList.contains("BigArtMode"), false);
      assert.equal(root.hasAttribute("data-ff-native-home"), false);
      const before = scans;
      root.classList.add("unrelated");
      await settle();
      assert.equal(scans, before, "detached class changes must not trigger a document scan");
    }
  } finally {
    stop();
    dom.window.close();
  }
});

test("Home watcher ignores unrelated DOM and focus churn, but discovers late and replaced structure", async () => {
  const dom = new JSDOM('<main><section id="other"></section></main>');
  const doc = dom.window.document;
  const main = doc.querySelector("main")!;
  const other = doc.querySelector("#other")!;
  const settle = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const stop = watchHome(doc, resolveRoles({}, "11362878"));
  try {
    // A Home root may mount before its native sibling sections exist.
    const root = doc.createElement("div");
    root.className = "TDMpZDgcBTU-";
    main.append(root);
    await settle();
    assert.equal(stop.report().activeRoots, 0);
    const complete = doc.createElement("div");
    complete.innerHTML = nativeHome("home");
    root.append(complete.firstElementChild!.firstElementChild!);
    await settle();
    assert.equal(stop.report().activeRoots, 1);
    assert.ok(root.matches(".BigArtMode[data-ff-native-home]"));
    const recent = root.querySelector(".l3JGrIrMK00-")!;
    const scans = stop.report().structureScans;
    for (let i = 0; i < 50; i++) {
      other.replaceChildren(doc.createElement("button"));
      recent.replaceChildren(doc.createElement("img"));
      root.classList.toggle("gpfocuswithin");
      await settle();
      assert.ok(root.matches(".BigArtMode[data-ff-native-home]"));
    }
    assert.equal(stop.report().structureScans, scans);
    assert.ok(stop.report().skippedBatches >= 50);
    assert.ok(stop.report().classCallbacks >= 50);
    root.classList.remove("BigArtMode");
    await settle();
    assert.ok(root.matches(".BigArtMode[data-ff-native-home]"));
    assert.equal(stop.report().classRepairs, 1);
    const feed = root.querySelector(".tnXUD5b4-eI-")!;
    const scroll = feed.parentElement!;
    feed.remove();
    await settle();
    assert.equal(stop.report().activeRoots, 0);
    assert.equal(root.hasAttribute("data-ff-native-home"), false);
    scroll.append(feed);
    await settle();
    assert.equal(stop.report().activeRoots, 1);
    // An ancestor may be replaced rather than the Home root itself.
    const wrapper = doc.createElement("div");
    main.append(wrapper);
    wrapper.append(root);
    await settle();
    wrapper.remove();
    await settle();
    assert.equal(stop.report().activeRoots, 0);
    assert.equal(root.classList.contains("BigArtMode"), false);
    assert.equal(root.hasAttribute("data-ff-native-home"), false);
  } finally {
    stop();
    dom.window.close();
  }
});
