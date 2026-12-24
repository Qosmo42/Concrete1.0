import type { Settings } from "../settings";
import { roleSelector, type Role, type RoleSelectors } from "./discovery";
import { routeCategory } from "./diagnostics";

export const ART_ROUTE_HANDOFF = "data-ff-art-route-handoff";
export const SHARED_HERO = "data-ff-shared-hero";
export const SHARED_HERO_SOURCE = "--ff-shared-hero-source";

/** MainRouteObserver already supplies authoritative route changes. Keep this
 * flag separate from the artwork restorer, which may be rebuilt as class
 * discovery changes. No additional observer, timer or per-frame work. */
export function markArtworkHandoff(doc: Document, previous: unknown, path: unknown): void {
  const from = routeCategory(previous);
  const to = routeCategory(path);
  if ((from === "home" && to === "game-detail") || (from === "game-detail" && to === "home"))
    doc.documentElement.setAttribute(ART_ROUTE_HANDOFF, to);
  else doc.documentElement.removeAttribute(ART_ROUTE_HANDOFF);
}

/**
 * Steam's main route transition animates the entire page to 95% size and
 * opacity zero, exposing the native (palette-tinted) backdrop at the midpoint.
 * Only the Home/details handoff should stay full size and visually opaque.
 *
 * Steam releases exiting pages on transitionend/transitioncancel. Keep a
 * small, real opacity transition on the retiring page and leave native
 * transition durations/listeners in place. Never disable the transition or
 * modify the carousel's independent artwork animation.
 */
export function artRouteCss(settings: Settings, roles: RoleSelectors): string {
  if (!settings.home || !settings.gameDetails) return "";
  const select = (role: Role) => {
    const value = roleSelector(roles, role);
    return value ? `:is(${value})` : "";
  };
  const host = select("artRouteHost"),
    page = select("artRouteWrapper"),
    enterStart = select("artRouteEnterStart"),
    enterEnd = select("artRouteEnterEnd"),
    exitStart = select("artRouteExitStart"),
    exitEnd = select("artRouteExitEnd"),
    home = select("homeRoot"),
    details = select("detailRoot");
  if (!host || !page || !enterStart || !enterEnd || !exitStart || !exitEnd || !home || !details)
    return "";

  let css = "";
  for (const [target, from, to] of [
    ["game-detail", home, details],
    ["home", details, home],
  ]) {
    const scope = `html[data-frosted-fluorite][data-ff-window="main"][${ART_ROUTE_HANDOFF}="${target}"] ${host}`;
    const incoming = `${page}:is(${enterStart},${enterEnd})`;
    const retiring = `${page}:is(${exitStart},${exitEnd}):has(${from})`;
    // Incoming: paint the actual destination, at its final native size.
    // Outgoing: keep the old page visually opaque until the destination mounts.
    css += `${scope} ${incoming}:has(${to}){transform:scale(1)!important;opacity:1!important;}\n`;
    css += `${scope} ${page}${exitStart}:has(${from}){transform:scale(1)!important;opacity:1!important;}\n`;
    css += `${scope} ${page}${exitEnd}:has(${from}){transform:scale(1)!important;opacity:.99!important;}\n`;
    // Home's hero mask is transparent at its base. Once the incoming page
    // exists, hide the retiring page so its dock/cards cannot show through
    // the new page's transparent areas. Visibility does not cancel the
    // opacity transition, so Steam still receives its own completion event.
    css += `${scope}:has(${incoming} ${to}) ${retiring}{visibility:hidden!important;}\n`;
  }
  return css;
}

/**
 * Keep native hero image lifecycle/timing, but remove the transformed and
 * transparent frames. The carousel's focus, labels and card transitions
 * are separate nodes. Unknown client image states retain native behavior.
 *
 * Render the same viewport-sized crop inside the existing clean details
 * art region, using the carried Home source only when positively identified. Only
 * the primary still image gets painted differently; the image container,
 * reflected artwork, logos, dock, scrolling, and TrailerHero media remain
 * native. The existing detail measurement clips paint, not layout.
 */
export function sharedHeroCss(settings: Settings, roles: RoleSelectors): string {
  if (!settings.home) return "";
  const q = (role: Role) => {
    const selector = roleSelector(roles, role);
    return selector ? `:is(${selector})` : "";
  };
  const root = 'html[data-frosted-fluorite][data-ff-window="main"]';
  const home = q("homeHero"),
    homeRoot = q("homeRoot"),
    image = q("homeHeroImage"),
    outgoing = q("homeHeroOutgoing"),
    preload = q("homeHeroPreload");
  if (!home || !homeRoot || !image || !outgoing || !preload) return "";
  // Match the native root directly so the first paint does not wait for
  // the existing Home layout observer to mark the root.
  const still = `${root} ${homeRoot}.BigArtMode ${home} img${image}`;
  // Keep animation-name and its native completion event; important paint
  // declarations override the animation's transform and opacity keyframes.
  let css = `${still}{transform:none!important;transition-property:none!important;object-fit:cover!important;object-position:center!important;}
${still}:not(${outgoing}){opacity:1!important;}
${still}${outgoing}{opacity:0!important;}`;
  if (!settings.gameDetails || !settings.cleanDetails) return css;
  // The return guard retains the carried source while Steam mounts Home.
  // Its native mask belongs to the hero container, including this temporary
  // background, so the bottom fade and all carousel furniture stay intact.
  const returning = `${root}[${SHARED_HERO}][${ART_ROUTE_HANDOFF}="home"] ${homeRoot}.BigArtMode ${home}:not(:has(img${image}:not(${outgoing},${preload})))::before`;
  css += `
${returning}{content:"";position:absolute;inset:0;background:var(${SHARED_HERO_SOURCE}) center/cover no-repeat;pointer-events:none;}`;
  const inner = q("detailInner"),
    header = q("detailHeader"),
    overview = q("detailOverview"),
    top = q("detailTopCapsule"),
    art = q("detailArt"),
    container = q("detailArtImage"),
    primary = q("detailHeroImage"),
    reflection = q("detailHeroReflection"),
    launch = q("launch");
  if (
    !inner ||
    !header ||
    !overview ||
    !top ||
    !art ||
    !container ||
    !primary ||
    !reflection ||
    !launch
  )
    return css;
  const canvas =
    settings.feed === "hidden"
      ? "calc(100vh - var(--basicui-footer-height,40px))"
      : "calc(100vh - 50px)";
  const clean = `${inner}:has(> ${header}):has(> ${overview}):not(:has(> ${launch}))`;
  const photo = `${art} ${container} img${primary}:not(${reflection},.trailerhero-logo)`;
  const target = `${clean} > ${header} ${top} ${photo}`;
  const carriedHeader = `${root}[${SHARED_HERO}] ${clean} > ${header}`;
  const fallback = `${carriedHeader} ${top}:not(:has(${photo}))::before`;
  // Steam hides this header until the native art is ready, despite mounting
  // the dock earlier. A captured, already-loaded source can paint immediately
  // in that reserved region. The pseudo is removed once the actual still
  // image mounts. It never becomes a media or focus target.
  css += `
${root} ${target}{--ff-shared-hero-height:${canvas};position:absolute!important;inset:auto!important;top:0!important;left:0!important;width:100%!important;height:var(--ff-shared-hero-height)!important;max-height:none!important;max-width:none!important;object-fit:cover!important;object-position:center!important;clip-path:inset(0 0 max(0px,calc(var(--ff-shared-hero-height) - var(--ff-art-height))) 0);}
${root}[${SHARED_HERO}] ${target}{content:var(${SHARED_HERO_SOURCE})!important;}
${carriedHeader}{opacity:1!important;}
${fallback}{content:"";position:absolute;inset:0 0 auto;height:${canvas};background:var(${SHARED_HERO_SOURCE}) center/cover no-repeat;clip-path:inset(0 0 max(0px,calc(${canvas} - var(--ff-art-height))) 0);pointer-events:none;}`;
  return css;
}
