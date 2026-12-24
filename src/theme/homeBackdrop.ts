import { roleSelector, type RoleSelectors } from "./discovery";
import { routeCategory } from "./diagnostics";
import { assetId } from "./trailerDiagnostic";
import { SHARED_HERO, SHARED_HERO_SOURCE } from "./artRoute";

const marker = "data-ff-home-return-art";
const property = "--ff-home-return-art";
const outgoingMarker = "data-ff-home-return-outgoing";
const stillMarker = "data-ff-home-return-still";
const RETURN_LIMIT_MS = 2000;
// Keep the native animation timeline alive but at its end during replacement.
// Release only after the short native crossfade interval, or immediately on input.
const HANDOFF_MS = 400;

type Selection = { index: number; game: number | undefined };
type Departure = { selection: Selection; source: string; path: unknown };

function imageSource(image: HTMLImageElement): string {
  return image.currentSrc || image.src;
}

function gameFor(card: Element): number | undefined {
  const id = card.getAttribute("data-appid");
  if (id && /^\d{1,10}$/.test(id)) return Number(id);
  for (const node of [
    card,
    ...Array.from(card.querySelectorAll("img,a[href],[style*='url(']")).slice(0, 8),
  ]) {
    for (const value of [
      node.tagName === "IMG" ? imageSource(node as HTMLImageElement) : null,
      node.getAttribute("src"),
      node.getAttribute("href"),
      node.getAttribute("style"),
    ]) {
      const id = value && assetId(value);
      if (id) return id;
    }
  }
  return undefined;
}

/**
 * Steam mounts the first game's hero before restoring the selected card when
 * returning from details. On that one transition, let the native image paint
 * the previously displayed source instead. Once Steam has the loaded correct art,
 * settle that one handoff without crossfading two differently framed copies.
 * Its src, class, masks, layout and React ownership remain native. No new artwork layer, focus
 * change, synchronous layout read, or idle polling.
 */
export class HomeBackdrop {
  private readonly carousel: string;
  private readonly card: string;
  private readonly hero: string;
  private readonly heroImage: string;
  private readonly outgoing: string;
  private readonly preload: string;
  private readonly shared: boolean;
  private route: unknown;
  private departure?: Departure;
  private returning = false;
  private observer?: MutationObserver;
  private observedRoot?: Element;
  private timeout?: number;
  private held = new Map<HTMLImageElement, string>();
  private restored = false;
  private patched = false;
  private handoff?: HTMLImageElement;
  private handoffTimeout?: number;
  private handoffReady = false;
  private still = new Set<Element>();
  private readonly onLoad = () => this.sync();

  constructor(
    private readonly doc: Document,
    roles: RoleSelectors,
  ) {
    this.carousel = roleSelector(roles, "nativeCarousel");
    this.card = roleSelector(roles, "nativeCard");
    this.hero = roleSelector(roles, "homeHero");
    this.heroImage = roleSelector(roles, "homeHeroImage");
    this.outgoing = roleSelector(roles, "homeHeroOutgoing");
    this.preload = roleSelector(roles, "homeHeroPreload");
    this.shared = !!(
      this.heroImage &&
      this.outgoing &&
      this.preload &&
      roleSelector(roles, "detailHeroImage")
    );
  }

  private root(): Element | undefined {
    const roots = this.doc.querySelectorAll("[data-ff-native-home].BigArtMode");
    return roots.length === 1 ? roots[0] : undefined;
  }

  private selection(root: Element): Selection | undefined {
    const carousel = this.carousel && root.querySelector(this.carousel);
    if (!carousel || !this.card) return undefined;
    const cards = [...carousel.querySelectorAll(this.card)].filter((card) => {
      const parent = card.parentElement?.closest(this.card);
      return !parent || !carousel.contains(parent);
    });
    const index = [
      (card: Element) => card.matches(".gpfocus") || !!card.querySelector(".gpfocus"),
      (card: Element) => card.matches(".gpfocuswithin") || !!card.querySelector(".gpfocuswithin"),
      (card: Element) => card.contains(this.doc.activeElement),
    ]
      .map((matches) => cards.findIndex(matches))
      .find((index) => index >= 0);
    return index === undefined ? undefined : { index, game: gameFor(cards[index]!) };
  }

  private images(root: Element): HTMLImageElement[] {
    const heroes = this.hero ? root.querySelectorAll(this.hero) : [];
    // A single verified native background; do not interfere with other
    // plugins' separate artwork, a changed Steam tree, or the game cards.
    if (heroes.length !== 1) return [];
    const images = [...heroes[0]!.querySelectorAll<HTMLImageElement>("img")];
    // Exclude native preloads and other plugins’ images on exact builds.
    return this.heroImage
      ? images.filter(
          (image) =>
            image.matches(this.heroImage) && !(this.preload && image.matches(this.preload)),
        )
      : images;
  }

  private active(images: HTMLImageElement[]): HTMLImageElement | undefined {
    return images.find((image) => !(this.outgoing && image.matches(this.outgoing)));
  }

  private setShared(source?: string): void {
    const root = this.doc.documentElement;
    if (source && this.shared) {
      root.style.setProperty(SHARED_HERO_SOURCE, `url(${JSON.stringify(source)})`);
      root.setAttribute(SHARED_HERO, "");
    } else {
      root.removeAttribute(SHARED_HERO);
      root.style.removeProperty(SHARED_HERO_SOURCE);
    }
  }

  private capture(path: unknown): Departure | undefined {
    const root = this.root();
    if (!root || typeof path !== "string") return undefined;
    const selection = this.selection(root);
    const image = this.active(this.images(root));
    if (
      !selection ||
      (!this.shared && selection.index === 0) ||
      !image?.complete ||
      !image.naturalWidth
    )
      return undefined;
    const source = imageSource(image);
    if (!source || !selection.game || assetId(path) !== selection.game) return undefined;
    const artGame = assetId(source);
    if (artGame && artGame !== selection.game) return undefined;
    // Custom grid art may not contain an app ID. The current native active
    // image and the selected card/target route are the identity in that case.
    if (image.hidden || image.style.display === "none" || image.style.opacity === "0")
      return undefined;
    return { selection, source, path };
  }

  onRoute(path: unknown): void {
    if (path === this.route) return;
    const previous = this.route;
    this.route = path;
    const from = routeCategory(previous);
    const to = routeCategory(path);
    this.stopReturn();
    if (from === "home" && to === "game-detail") {
      this.departure = this.capture(path);
      this.setShared(this.departure?.source);
    } else if (to === "home" && from === "game-detail" && this.departure?.path === previous) {
      this.beginReturn();
    } else {
      this.departure = undefined;
      this.setShared();
    }
  }

  private beginReturn(): void {
    const win = this.doc.defaultView;
    if (!win) return;
    this.returning = true;
    this.observer = new win.MutationObserver(() => this.sync());
    // Wait only for the new Home mount; narrow to its own subtree immediately.
    this.observer.observe(this.doc.body || this.doc.documentElement, {
      childList: true,
      subtree: true,
    });
    this.doc.addEventListener("load", this.onLoad, true);
    this.timeout = win.setTimeout(() => this.finish(), RETURN_LIMIT_MS);
    this.sync();
  }

  private release(image: HTMLImageElement): void {
    image.removeAttribute(marker);
    image.removeAttribute(outgoingMarker);
    image.style.removeProperty(property);
    this.held.delete(image);
  }

  private clearHandoff(): void {
    if (this.handoffTimeout !== undefined) this.doc.defaultView?.clearTimeout(this.handoffTimeout);
    this.handoffTimeout = undefined;
    this.handoff = undefined;
    this.handoffReady = false;
    for (const element of this.still) element.removeAttribute(stillMarker);
    this.still.clear();
  }

  private settle(active: HTMLImageElement, images: HTMLImageElement[], root: Element): void {
    if (this.handoff !== active) {
      this.clearHandoff();
      this.handoff = active;
      const hero = active.closest(this.hero);
      // Native clients may animate a dedicated image wrapper instead of the
      // image itself. Stop at the first shared wrapper, never animate the
      // entire Home hero, route, its masks, or the carousel.
      for (
        let node: Element | null = active;
        node && node !== hero && node !== root;
        node = node.parentElement
      ) {
        if (images.some((image) => image !== active && node!.contains(image))) break;
        node.setAttribute(stillMarker, "");
        this.still.add(node);
      }
      this.handoffTimeout = this.doc.defaultView?.setTimeout(() => {
        this.handoffReady = true;
        this.sync();
      }, HANDOFF_MS);
    }
    // The outgoing element still has our selected source, but it is a
    // different crop/scale. Never composite it with the now-ready native one.
    for (const image of this.held.keys()) image.setAttribute(outgoingMarker, "");
  }

  private sync(): void {
    if (!this.returning || !this.departure) return;
    const root = this.root();
    if (!root) return;
    if (this.observedRoot !== root) {
      this.observer?.disconnect();
      this.observer?.observe(this.doc.body || this.doc.documentElement, {
        childList: true,
        subtree: true,
      });
      this.observer?.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class", "src", "srcset", "hidden"],
      });
      this.observedRoot = root;
    }
    const selection = this.selection(root);
    if (
      selection &&
      (selection.index !== this.departure.selection.index ||
        (selection.game !== undefined && selection.game !== this.departure.selection.game))
    ) {
      // Do not hold the old game if Steam or the player selects another.
      this.finish();
      return;
    }
    const images = this.images(root);
    const active = this.active(images);
    for (const [image, original] of this.held) {
      if (!images.includes(image) || image.src !== original) this.release(image);
    }
    if (!active) return;
    const source = active.src || imageSource(active);
    if (
      source === this.departure.source &&
      imageSource(active) === source &&
      active.complete &&
      active.naturalWidth
    ) {
      if (selection) this.restored = true;
      // Steam can reuse an img and change src before that request finishes.
      // Once the same node really loads the selected art, it is incoming,
      // not an outgoing layer, even if it was temporarily held.
      if (this.held.has(active)) this.release(active);
      if (this.patched) this.settle(active, images, root);
      if (this.restored && !this.held.size && (!this.handoff || this.handoffReady)) this.finish();
      return;
    }
    if (this.handoff && this.restored) {
      this.finish();
      return;
    }
    if (this.handoff) {
      this.clearHandoff();
      for (const image of this.held.keys()) image.removeAttribute(outgoingMarker);
    }
    if (this.restored || !source) return;
    // Use the same native replaced element rather than hiding it or making
    // an overlay with guessed geometry. CSS content is paint-only ownership;
    // do not rewrite src (which React and Steam use to track image loading).
    if (!this.held.has(active)) {
      this.patched = true;
      this.held.set(active, source);
      active.style.setProperty(property, `url(${JSON.stringify(this.departure.source)})`);
      active.setAttribute(marker, "");
    }
  }

  private stopReturn(): void {
    this.returning = false;
    this.restored = false;
    this.patched = false;
    this.clearHandoff();
    this.observer?.disconnect();
    this.doc.removeEventListener("load", this.onLoad, true);
    this.observer = undefined;
    this.observedRoot = undefined;
    if (this.timeout !== undefined) this.doc.defaultView?.clearTimeout(this.timeout);
    this.timeout = undefined;
    for (const image of this.held.keys()) this.release(image);
  }

  private finish(): void {
    this.stopReturn();
    this.departure = undefined;
    this.setShared();
  }

  dispose(): void {
    this.finish();
    this.route = undefined;
  }
}
