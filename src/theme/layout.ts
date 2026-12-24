import { roleSelector, type RoleSelectors, type Role } from "./discovery";

const selector = (roles: RoleSelectors, role: Role) => roleSelector(roles, role) || ":not(*)";
const own = "data-ff-native-home";
type Work = (name: string, duration: number) => void;
const noopWork: Work = () => {};

// Each watcher receives an immutable resolved-role snapshot; avoid rebuilding
// the same selectors on every DOM mutation or geometry measurement.
function cachedSelector(roles: RoleSelectors) {
  const selectors = new Map<Role, string>();
  return (role: Role) => {
    let value = selectors.get(role);
    if (value === undefined) {
      value = selector(roles, role);
      selectors.set(role, value);
    }
    return value;
  };
}

export type HomeLayout = (() => void) & {
  report(): {
    activeRoots: number;
    mutationBatches: number;
    skippedBatches: number;
    structureScans: number;
    classCallbacks: number;
    classRepairs: number;
    maxScanMs: number;
    maxMutationMs: number;
  };
};

/** Home must have both native sibling sections. No generic content or game-detail roots. */
export function watchHome(doc: Document, roles: RoleSelectors, work: Work = noopWork): HomeLayout {
  const win = doc.defaultView!;
  const sel = cachedSelector(roles);
  const rootSelector = sel("homeRoot");
  const containerSelector = [rootSelector, sel("homeScroll"), sel("homeRecentHost")].join(",");
  const structureSelector = [containerSelector, sel("homeFeed"), sel("recent")].join(",");
  const owned = new Map<Element, { hadBigArt: boolean; observer: MutationObserver }>();
  let mutationBatches = 0;
  let skippedBatches = 0;
  let structureScans = 0;
  let classCallbacks = 0;
  let classRepairs = 0;
  let maxScanMs = 0;
  let maxMutationMs = 0;
  const release = (root: Element, state: { hadBigArt: boolean; observer: MutationObserver }) => {
    state.observer.disconnect();
    root.removeAttribute(own);
    if (!state.hadBigArt) root.classList.remove("BigArtMode");
  };
  const sync = () => {
    const started = performance.now();
    structureScans++;
    const next = new Set<Element>();
    for (const root of doc.querySelectorAll(rootSelector)) {
      const area = root.querySelector(`:scope > :is(${sel("homeScroll")})`);
      if (!area) continue;
      const recent = area.querySelector(`:scope > :is(${sel("homeRecentHost")})`);
      const feed = area.querySelector(`:scope > :is(${sel("homeFeed")})`);
      if (!recent?.querySelector(sel("recent")) || !feed) continue;
      if (root.closest(sel("detailInner"))) continue;
      next.add(root);
      if (!owned.has(root)) {
        const observer = new win.MutationObserver(() => {
          classCallbacks++;
          // Ordinary native focus classes and our own Big Art write need no
          // document scan. Verify the full structure if it needs repair.
          if (
            !root.matches(rootSelector) ||
            !root.classList.contains("BigArtMode") ||
            !root.hasAttribute(own)
          ) {
            classRepairs++;
            sync();
          }
        });
        owned.set(root, { hadBigArt: root.classList.contains("BigArtMode"), observer });
        observer.observe(root, { attributes: true, attributeFilter: ["class"] });
      }
      if (!root.classList.contains("BigArtMode")) root.classList.add("BigArtMode");
      if (!root.hasAttribute(own)) root.setAttribute(own, "");
    }
    for (const [root, state] of owned)
      if (!next.has(root)) {
        release(root, state);
        owned.delete(root);
      }
    const elapsed = performance.now() - started;
    maxScanMs = Math.max(maxScanMs, elapsed);
    work("homeStructureScan", elapsed);
  };
  const mo = new win.MutationObserver((records) => {
    const started = performance.now();
    mutationBatches++;
    // Discover late or replaced Home sections, including roots inserted or
    // removed inside an ancestor. Ignore unrelated cards, popups, and text.
    if (
      records.some(
        (record) =>
          (record.target.nodeType === 1 && (record.target as Element).matches(containerSelector)) ||
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              ((node as Element).matches(structureSelector) ||
                (node as Element).querySelector(structureSelector)),
          ),
      )
    )
      sync();
    else skippedBatches++;
    const elapsed = performance.now() - started;
    maxMutationMs = Math.max(maxMutationMs, elapsed);
    work("homeMutation", elapsed);
  });
  mo.observe(doc.body || doc.documentElement, { childList: true, subtree: true });
  sync();
  return Object.assign(
    () => {
      mo.disconnect();
      for (const [root, state] of owned) release(root, state);
      owned.clear();
    },
    {
      report: () => ({
        activeRoots: owned.size,
        mutationBatches,
        skippedBatches,
        structureScans,
        classCallbacks,
        classRepairs,
        maxScanMs,
        maxMutationMs,
      }),
    },
  );
}

/** Untransformed layout coordinates. Do not read the moving artwork height,
 * visual rectangles, or scrollTop: those made height a feedback loop.
 */
function layoutTop(el: HTMLElement): number {
  let y = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
    y += node.offsetTop + (node === el ? 0 : node.clientTop);
  }
  return y;
}

export interface DetailLayout {
  setRoute(active: boolean | undefined): void;
  refresh(): void;
  dispose(): void;
  report(): {
    activePages: number;
    resizeTargets: number;
    layoutUpdates: number;
    structureScans: number;
    measureCalls: number;
    maxMeasureMs: number;
  };
}

/** Observe only independent native control sizes; produce CSS geometry before
 * paint, never resample the hero or poll outside the active detail route.
 */
export function watchDetails(
  doc: Document,
  roles: RoleSelectors,
  onRoots: (roots: readonly HTMLElement[]) => void = () => {},
  work: Work = noopWork,
): DetailLayout {
  const win = doc.defaultView!;
  const sel = cachedSelector(roles);
  type Page = {
    inner: HTMLElement;
    header: HTMLElement;
    overview: HTMLElement;
    art: HTMLElement;
    dock: HTMLElement;
    root: HTMLElement;
    cloud: HTMLElement | null;
    hltb: HTMLElement | null;
    hltbRow: HTMLElement | null;
  };
  let pages: Page[] = [];
  // HLTB mounts an initially hidden row while it fetches stats and hydrates
  // the layout preference. Remember only the last confirmed Default mode and
  // its measured logo clearance in this document/viewport; never read plugin
  // storage or make a hidden plugin row focusable.
  let hltbDefaultKnown = false;
  let hltbClearance: { width: number; height: number; scale: number; pixels: number } | undefined;
  const hltbModeObserver = new win.MutationObserver(() => measure());
  let observed = new Set<Element>();
  let route: boolean | undefined;
  let observing = false;
  let disposed = false;
  let structureScans = 0;
  let layoutUpdates = 0;
  let measureCalls = 0;
  let maxMeasureMs = 0;
  const independent = [
    "detailInner",
    "detailHeader",
    "detailOverview",
    "detailRoot",
    "detailPlaySection",
    "detailCloud",
    "detailTopCapsule",
  ]
    .map((r) => sel(r as Role))
    .join(",");
  const resize = win.ResizeObserver ? new win.ResizeObserver(() => measure()) : null;
  function clearPage(page: Page) {
    page.inner.style.removeProperty("--ff-detail-controls-height");
    page.inner.style.removeProperty("--ff-detail-art-top");
    page.inner.style.removeProperty("--ff-detail-hltb-height");
  }
  function measure() {
    if (disposed || route === false || !pages.length) return;
    const started = performance.now();
    measureCalls++;
    // Read every independent box first, then write. The observed dock and
    // cloud sizes are independent of the hero's calculated height.
    const measurements = pages.flatMap(({ inner, overview, art, dock, cloud, hltb, hltbRow }) => {
      if (!inner.isConnected || !dock.offsetHeight) return [];
      const bottom = Math.max(
        layoutTop(dock) + dock.offsetHeight,
        cloud?.offsetHeight ? layoutTop(cloud) + cloud.offsetHeight : 0,
      );
      // Reserve only actual in-flow space for unknown or unstyled add-ons.
      // The verified HLTB default row is an overlay with a zero-height wrapper.
      // Its measured height clears the logo, never resizes the hero or dock.
      const flow = hltb?.offsetHeight ?? 0;
      const row = hltbRow?.offsetHeight ?? 0;
      const defaultMode = hltbRow?.matches(
        ".hltb-info:not(.hltb-info-clean,.hltb-info-clean-default)",
      );
      const pendingMode = hltbRow?.classList.contains("hltb-info-absolute");
      if (defaultMode) hltbDefaultKnown = true;
      else if (hltbRow?.matches(".hltb-info-clean,.hltb-info-clean-default")) {
        hltbDefaultKnown = false;
        hltbClearance = undefined;
      }
      const width = win.innerWidth;
      const viewportHeight = win.innerHeight;
      const scale = Math.min(
        1.5,
        Math.max(
          0.75,
          Number(hltbRow?.style.getPropertyValue("--hltb-text-scale")) ||
            (pendingMode ? hltbClearance?.scale : 1) ||
            1,
        ),
      );
      let hltbHeight = 0;
      if (flow === 0 && (defaultMode || (pendingMode && hltbDefaultKnown))) {
        if (defaultMode && row > 0) {
          hltbHeight = row + 6;
          hltbClearance = { width, height: viewportHeight, scale, pixels: hltbHeight };
        } else {
          const known = hltbClearance;
          // Exact last height when the display and text scale are unchanged.
          // For the first hidden Default row, approximate the two native text
          // lines, padding and border until the independent row can be measured.
          hltbHeight =
            known?.width === width && known.height === viewportHeight && known.scale === scale
              ? known.pixels
              : Math.round(28 + 31.2 * scale);
        }
      }
      const height = Math.round(bottom - layoutTop(overview) + flow);
      const top = Math.max(0, Math.round(layoutTop(art)));
      return height > 0 && height < win.innerHeight ? [{ inner, height, top, hltbHeight }] : [];
    });
    for (const { inner, height, top, hltbHeight } of measurements) {
      const controls = height + "px",
        start = top + "px",
        clearance = hltbHeight + "px";
      if (
        inner.style.getPropertyValue("--ff-detail-controls-height") !== controls ||
        inner.style.getPropertyValue("--ff-detail-art-top") !== start ||
        inner.style.getPropertyValue("--ff-detail-hltb-height") !== clearance
      ) {
        inner.style.setProperty("--ff-detail-controls-height", controls);
        inner.style.setProperty("--ff-detail-art-top", start);
        inner.style.setProperty("--ff-detail-hltb-height", clearance);
        layoutUpdates++;
      }
    }
    const elapsed = performance.now() - started;
    maxMeasureMs = Math.max(maxMeasureMs, elapsed);
    work("detailMeasure", elapsed);
  }
  function scan() {
    if (disposed || route === false) return;
    const started = performance.now();
    structureScans++;
    const next: Page[] = [];
    for (const inner of doc.querySelectorAll<HTMLElement>(sel("detailInner"))) {
      const header = inner.querySelector<HTMLElement>(`:scope > :is(${sel("detailHeader")})`);
      const overview = inner.querySelector<HTMLElement>(`:scope > :is(${sel("detailOverview")})`);
      const art = header?.querySelector<HTMLElement>(sel("detailTopCapsule"));
      const root = overview?.querySelector<HTMLElement>(sel("detailRoot"));
      const dock = root?.querySelector<HTMLElement>(`:scope > :is(${sel("detailPlaySection")})`);
      if (!header || !overview || !art || !root || !dock) continue;
      const cloud = root.querySelector<HTMLElement>(`:scope > :is(${sel("detailCloud")})`);
      let hltb: HTMLElement | null = null;
      for (
        let sibling = header.nextElementSibling;
        sibling && sibling !== overview;
        sibling = sibling.nextElementSibling
      ) {
        if (sibling.id === "hltb-for-deck") hltb = sibling as HTMLElement;
      }
      const hltbRow =
        hltb?.querySelector<HTMLElement>(":scope > :is(.hltb-info,.hltb-info-absolute)") ?? null;
      next.push({ inner, header, overview, art, root, dock, cloud, hltb, hltbRow });
    }
    for (const page of pages) if (!next.some((n) => n.inner === page.inner)) clearPage(page);
    const nextObserved = new Set<Element>();
    for (const page of next) {
      nextObserved.add(page.dock);
      if (page.cloud) nextObserved.add(page.cloud);
      if (page.hltb) nextObserved.add(page.hltb);
      if (page.hltbRow) nextObserved.add(page.hltbRow);
      // Third-party bars inserted before the native dock can affect its
      // untransformed offset without resizing the dock itself. Observe those
      // siblings, not the layout container or hero whose height we control.
      for (
        let node: Element | null = page.dock;
        node && node !== page.overview;
        node = node.parentElement
      ) {
        for (
          let sibling = node.previousElementSibling;
          sibling;
          sibling = sibling.previousElementSibling
        )
          nextObserved.add(sibling);
      }
    }
    for (const element of observed) if (!nextObserved.has(element)) resize?.unobserve(element);
    for (const element of nextObserved) if (!observed.has(element)) resize?.observe(element);
    observed = nextObserved;
    const oldRoots = pages.map((p) => p.root);
    const roots = next.map((p) => p.root);
    pages = next;
    hltbModeObserver.disconnect();
    for (const page of pages) {
      if (page.hltb)
        hltbModeObserver.observe(page.hltb, {
          attributes: true,
          attributeFilter: ["style", "hidden"],
        });
      if (page.hltbRow)
        hltbModeObserver.observe(page.hltbRow, {
          attributes: true,
          attributeFilter: ["class", "style"],
        });
    }
    if (oldRoots.length !== roots.length || roots.some((r, i) => r !== oldRoots[i])) onRoots(roots);
    measure();
    work("detailStructureScan", performance.now() - started);
  }
  // Only structural insertions/replacements or actual page mutations trigger
  // discovery. A Home animation, clock, or unrelated popup is not a detail scan.
  const mutation = new win.MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          pages.some(({ root, inner, header, overview, hltb }) =>
            [root, inner, header, overview, hltb].some((element) => record.target === element),
          ) ||
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              ((node as Element).matches(independent) ||
                (node as Element).querySelector(independent)),
          ),
      )
    )
      scan();
  });
  function stopPageWork() {
    mutation.disconnect();
    hltbModeObserver.disconnect();
    win.removeEventListener("resize", measure);
    observing = false;
    for (const el of observed) resize?.unobserve(el);
    observed.clear();
    const hadPages = pages.length > 0;
    for (const page of pages) clearPage(page);
    pages = [];
    if (hadPages) onRoots([]);
  }
  function setRoute(active: boolean | undefined) {
    if (disposed) return;
    route = active;
    if (active === false) {
      stopPageWork();
      return;
    }
    if (!observing) {
      mutation.observe(doc.body || doc.documentElement, { childList: true, subtree: true });
      win.addEventListener("resize", measure);
      observing = true;
      scan();
    }
  }
  // Starting is explicit: an authoritative Home route never starts a DOM watcher.
  return {
    setRoute,
    refresh() {
      // Older browser engines without ResizeObserver retain an inexpensive
      // route-local size fallback via the existing engine keepalive.
      if (!resize && observing && pages.length) measure();
    },
    report: () => ({
      activePages: pages.length,
      resizeTargets: observed.size,
      layoutUpdates,
      structureScans,
      measureCalls,
      maxMeasureMs: Math.round(maxMeasureMs * 100) / 100,
    }),
    dispose() {
      stopPageWork();
      disposed = true;
      resize?.disconnect();
    },
  };
}

/** Identify Power by Steam's own localized context-menu heading plus its real
 * menu structure. Never match generic dropdowns or change native handlers. */
export function watchPowerMenu(
  doc: Document,
  roles: RoleSelectors,
  localizedPower: () => string | undefined,
  work: Work = noopWork,
) {
  const attribute = "data-ff-power-menu";
  const header = selector(roles, "contextHeader");
  const container = selector(roles, "contextContainer");
  const contents = selector(roles, "contextContents");
  const owned = new Set<Element>();
  let batches = 0,
    scans = 0,
    skipped = 0,
    maxScanMs = 0;
  const sync = () => {
    const started = performance.now();
    scans++;
    const menus = doc.querySelectorAll(".BasicUIContextMenu");
    const title = menus.length ? localizedPower()?.trim() : undefined;
    const next = new Set<Element>();
    if (title) {
      for (const menu of menus) {
        if (menu.querySelector(`:scope > :is(${header})`)?.textContent?.trim() !== title) continue;
        if (!menu.querySelector(`:scope > :is(${container}) > :is(${contents})`)) continue;
        next.add(menu);
        if (!owned.has(menu)) menu.setAttribute(attribute, "");
      }
    }
    for (const menu of owned) if (!next.has(menu)) menu.removeAttribute(attribute);
    owned.clear();
    for (const menu of next) owned.add(menu);
    maxScanMs = Math.max(maxScanMs, performance.now() - started);
  };
  const observer = new doc.defaultView!.MutationObserver((records) => {
    const started = performance.now();
    batches++;
    // Context menus have a verified semantic class. A mutation outside them
    // matters only if it inserts or removes a context-menu element/subtree.
    // Existing headings, replacement rows, and menu removals still rescan.
    const menu = ".BasicUIContextMenu";
    const relevant = records.some((record) => {
      const target =
        record.target.nodeType === 1 ? (record.target as Element) : record.target.parentElement;
      if (target?.closest(menu)) return true;
      if (record.type !== "childList") return false;
      return [...record.addedNodes, ...record.removedNodes].some(
        (node) =>
          node.nodeType === 1 &&
          ((node as Element).matches(menu) || (node as Element).querySelector(menu)),
      );
    });
    if (relevant) sync();
    else skipped++;
    work("powerMutation", performance.now() - started);
  });
  observer.observe(doc.body || doc.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  sync();
  return Object.assign(
    () => {
      observer.disconnect();
      for (const menu of owned) menu.removeAttribute(attribute);
      owned.clear();
    },
    {
      report: () => ({ batches, scans, skipped, maxScanMs: Math.round(maxScanMs * 100) / 100 }),
    },
  );
}
