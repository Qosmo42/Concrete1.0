import type { Settings } from "../settings";
import { roleSelector, type Role, type RoleSelectors } from "./discovery";

const SCOPE = "html[data-frosted-fluorite]";

export const glass = `
  background: var(--ff-glass-solid) !important;
  background: var(--ff-glass) !important;
  backdrop-filter: blur(var(--ff-blur)) saturate(var(--ff-saturation)) !important;
  -webkit-backdrop-filter: blur(var(--ff-blur)) saturate(var(--ff-saturation)) !important;
  border: 1px solid var(--ff-border) !important;
  border-radius: var(--ff-radius) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.13), 0 10px 32px rgba(0,0,0,.18);
  box-sizing: border-box;
`;

// Native-surfaces is the normal 0.5.8 renderer. Full is the 0.5.5 baseline. Visible-scrims changes only closed scrims.
// Overlay-only keeps the true, active host backdrop and uses the same
// gradient, opacity, border and shadow for the individual glass panels.
export type FrostPolicy = "native-surfaces" | "full" | "visible-scrims" | "overlay-only";
const tintGlass = glass.replaceAll("blur(var(--ff-blur)) saturate(var(--ff-saturation))", "none");
export function panelGlass(policy: FrostPolicy): string {
  return policy === "overlay-only" || policy === "native-surfaces" ? tintGlass : glass;
}
export function panelBlur(policy: FrostPolicy): string {
  return policy === "overlay-only" || policy === "native-surfaces"
    ? "none"
    : "blur(var(--ff-blur))";
}

export const soft = `
  background: rgba(var(--ff-accent-rgb),.13) !important;
  border-radius: calc(var(--ff-radius) * .75) !important;
  border-color: var(--ff-border) !important;
  color: var(--ff-text) !important;
`;

export const accent = `
  background: linear-gradient(135deg, color-mix(in srgb,var(--ff-accent) 88%,white), color-mix(in srgb,var(--ff-accent) 60%,white)) !important;
  border-radius: calc(var(--ff-radius) * .75) !important;
  color: var(--ff-focus-text) !important;
`;

function lookup(selectors: RoleSelectors, role: Role): string {
  const value = roleSelector(selectors, role);
  return value ? `:is(${value})` : "";
}

/** Native frost is one plain filter, never an identity filter at blur=0. */
export function nativeBlur(settings: Settings): string {
  return settings.reducedEffects || settings.blur === 0 ? "none" : "blur(var(--ff-blur))";
}

/**
 * Verified standalone context menus can outlive a previous native modal
 * during a transition. Require the actual mounted native list, not a title,
 * generic overlay, or empty context shell. No nested :has selectors.
 */
function standaloneContext(selectors: RoleSelectors): { root: string; marker: string } | undefined {
  const modal = lookup(selectors, "contextModal");
  const container = lookup(selectors, "contextContainer");
  const contents = lookup(selectors, "contextContents");
  if (!modal || !container || !contents) return;
  const root = `.BasicUIContextMenu${modal}:not(.FullModalOverlay *)`;
  const list = `> ${container} > ${contents}`;
  return { root: `${root}:has(${list})`, marker: `${root} ${list}` };
}

function rule(selector: string, body: string): string {
  return selector ? `${selector} { ${body} }\n` : "";
}

/** Keep the native action model and distinguish purpose from focus. */
export function buttonCss(settings: Settings, selectors: RoleSelectors): string {
  if (![settings.gameDetails, settings.menus, settings.qam, settings.settings].some(Boolean))
    return "";

  const button = `${SCOPE} .BasicUI .DialogButton`;
  const enabled = ":not(:disabled,.Disabled,[aria-disabled=true])";
  const focus = ":is(.gpfocus,:focus)";
  let css = rule(button, "border-radius:calc(var(--ff-radius) * .65) !important;");
  css += rule(
    `${button}${enabled}:not(.Primary,.Destructive)`,
    "background:rgba(var(--ff-accent-rgb),.16) !important; color:var(--ff-text) !important;",
  );
  css += rule(
    `${button}.Primary${enabled}`,
    "background:linear-gradient(135deg, color-mix(in srgb,var(--ff-accent) 43%,#1b202c), color-mix(in srgb,var(--ff-accent) 32%,#1b202c)) !important; color:#fff !important;",
  );
  css += rule(
    `${button}.Destructive${enabled}`,
    "background:linear-gradient(135deg,#a44852,#702f3d) !important; color:#fff !important;",
  );
  css += rule(
    `${button}${enabled}${focus}`,
    "background:color-mix(in srgb,var(--ff-accent) 48%,white) !important; color:var(--ff-focus-text) !important; box-shadow:0 0 0 2px #fbf6ff !important;",
  );
  css += rule(
    `${button}.Primary${enabled}${focus}`,
    "background:color-mix(in srgb,var(--ff-accent) 65%,white) !important; color:var(--ff-focus-text) !important;",
  );
  css += rule(
    `${button}.Destructive${enabled}${focus}`,
    "background:#f4b2b9 !important; color:#482029 !important;",
  );

  if (!settings.gameDetails) return css;
  const play = lookup(selectors, "play");
  const group = lookup(selectors, "playGroup");
  const green = lookup(selectors, "playGreen");
  const disabled = lookup(selectors, "playDisabled");
  const action = lookup(selectors, "detailActions");
  const wrapper = lookup(selectors, "detailActionButton");
  if (play) {
    css += rule(`${SCOPE} ${play}`, "border-radius:calc(var(--ff-radius) * .65) !important;");
    // Do not override native Install/Update/Resume/Stop state colours.
    if (group && green) {
      const child = lookup(selectors, "playAction"),
        split = lookup(selectors, "playSplit");
      const parts = [play, child, split].filter(Boolean).join(",");
      const greenPlay = `${SCOPE} :is(${group}${green}${enabled} :is(${parts}),${play}${green},${group}${green})${enabled}`;
      css += rule(
        greenPlay,
        "background:linear-gradient(135deg,color-mix(in srgb,var(--ff-accent) 50%,#151a24),color-mix(in srgb,var(--ff-accent) 36%,#151a24)) !important; color:white !important;",
      );
      css += rule(
        `${greenPlay}${focus}`,
        "background:color-mix(in srgb,var(--ff-accent) 55%,white) !important; color:var(--ff-focus-text) !important; box-shadow:0 0 0 2px var(--ff-accent) !important;",
      );
    }
    if (disabled && group) {
      css += rule(
        `${SCOPE} ${group}${disabled} ${play}`,
        "background:rgba(110,110,120,.3) !important; color:#b5b2bc !important;",
      );
    }
  }
  if (wrapper) {
    css += rule(
      `${SCOPE} ${wrapper}`,
      "background:rgba(var(--ff-accent-rgb),.16) !important; border-radius:calc(var(--ff-radius) * .65) !important;",
    );
  }
  if (action) {
    css += rule(`${SCOPE} ${action}`, soft);
    css += rule(
      `${SCOPE} ${action}${focus}`,
      "background:color-mix(in srgb,var(--ff-accent) 48%,white) !important; color:var(--ff-focus-text) !important;",
    );
  }
  return css;
}

/** Scale within both viewport axes, so a wide or tall screen cannot make a
 * game logo disproportionate. The CSS box fits art without distorting it. */
function logoBounds(percent: number, width: number, widthAtHeight: number, height: number) {
  const scaled = (value: number) => Number(((value * percent) / 100).toFixed(2));
  return {
    width: `min(${scaled(width)}vw,${scaled(widthAtHeight)}vh)`,
    height: `${scaled(height)}vh`,
  };
}

/** Only take over a positively identified, dedicated logo subtree. Keep
 * Steam's artwork data, text fallback, native image and action dock intact. */
function gameLogoCss(settings: Settings, hero: string, selectors: RoleSelectors): string {
  const title = lookup(selectors, "detailTitle");
  const region = lookup(selectors, "detailLogoRegion");
  const art = lookup(selectors, "detailArt");
  if (!title || !region) return "";
  // The native logo alone identifies the subtree; never mistake a logo
  // injected by TrailerHero for Steam's original image.
  const nativeImage = "img:not(.trailerhero-logo)";
  const anchorFor = (root: string) =>
    `${root} > :is(${title}:has(${nativeImage}),${region}:has(${title} ${nativeImage}),:has(${region} ${title} ${nativeImage})):not(:has(${[art, "button", "input", "[role=button]"].filter(Boolean).join(",")}))`;
  const imageFor = (anchor: string) =>
    `${anchor}${title}:not(:has(${title} ${nativeImage})) ${nativeImage},${anchor} ${title}:not(:has(${title} ${nativeImage})) ${nativeImage}`;
  const pathFor = (anchor: string) =>
    `${anchor} :has(${title} ${nativeImage}),${anchor} ${title}:has(${nativeImage}),${anchor} ${title} :has(${nativeImage})`;
  const anchor = anchorFor(hero);
  const image = imageFor(anchor);
  const box = logoBounds(settings.gameLogoSize, 30, 55, 20);
  const placement = `inset:auto auto calc(var(--ff-dock-overlap) + max(12px,2vh) + var(--ff-hltb-clearance,0px)) clamp(16px,3vw,64px)!important;width:${box.width}!important;height:min(${box.height},calc((100% - var(--ff-hltb-clearance,0px)) * .36))!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;`;
  let css = "";
  if (!settings.showGameLogo) {
    css += rule(image, "visibility:hidden!important;");
  } else {
    css += rule(
      anchor,
      `position:absolute!important;${placement}transform:none!important;translate:none!important;scale:none!important;display:flex!important;align-items:flex-end!important;justify-content:flex-start!important;box-sizing:border-box;overflow:visible!important;z-index:1;`,
    );
    // Override the native per-game BoxSizer geometry inside this specific
    // title subtree only. Don't modify the metadata or mount a duplicate logo.
    css += rule(
      pathFor(anchor),
      "position:static!important;inset:auto!important;transform:none!important;translate:none!important;scale:none!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;display:flex!important;align-items:flex-end!important;justify-content:flex-start!important;box-sizing:border-box;overflow:visible!important;",
    );
    css += rule(
      image,
      "position:static!important;inset:auto!important;transform:none!important;translate:none!important;scale:none!important;display:block!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;object-position:left bottom!important;",
    );
  }

  // TrailerHero 1.7.3.1 can identify the native logo's immediate parent as
  // its only candidate for the hero. The 0.5.18 capture shows that shrinking
  // and moving that parent makes the candidate fail the upstream heuristic.
  // Keep the entire native logo ancestry the size of the hero when its
  // renderer is installed; move only the actual image. The parent remains
  // eligible before and after TrailerHero mounts its video. No DOM mutation,
  // fake asset URL, forced render, runtime hook, or new observer is needed.
  const compatHero = hero.replace(SCOPE, `${SCOPE}:has(> head > #trailerhero-style)`);
  const compatAnchor = anchorFor(compatHero);
  const compatImage = imageFor(compatAnchor);
  const full =
    "width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;transform:none!important;translate:none!important;scale:none!important;box-sizing:border-box;display:block!important;overflow:visible!important;filter:none!important;pointer-events:none!important;";
  css += rule(
    compatAnchor,
    `position:absolute!important;inset:0!important;${full}z-index:1!important;`,
  );
  // Explicitly position each native wrapper, including the immediate image
  // parent where TrailerHero inserts its absolutely positioned media.
  css += rule(
    `${compatAnchor} :has(${nativeImage})`,
    `position:relative!important;inset:auto!important;${full}z-index:auto!important;`,
  );
  css += rule(
    `${compatAnchor}.trailerhero-target,${compatAnchor} .trailerhero-target:has(${nativeImage})`,
    "overflow:hidden!important;isolation:isolate!important;",
  );
  const assisted = `${compatHero} .trailerhero-logo`;
  if (!settings.showGameLogo) {
    css += rule(`${compatImage},${assisted}`, "visibility:hidden!important;");
  } else {
    const imageBox = `position:absolute!important;${placement}display:block!important;object-fit:contain!important;object-position:left bottom!important;pointer-events:none!important;`;
    css += rule(
      compatImage,
      `${imageBox}z-index:4!important;filter:drop-shadow(0 5px 16px rgba(0,0,0,.55));`,
    );
    // Preserve the plugin's loading/fade behavior, while using the same
    // responsive bounds for its optional replacement logo.
    css += rule(assisted, `${imageBox}z-index:5!important;`);
    css += rule(
      imageFor(anchorFor(`${compatHero}:has(.trailerhero-logo.trailerhero-visible)`)),
      "visibility:hidden!important;",
    );
  }
  return css;
}

/** The cinematic launch logo is separate from the hero's game title and
 * does not share positioning or visibility. Native launch status stays put. */
function launchLogoCss(settings: Settings, overlay: string, selectors: RoleSelectors): string {
  const logo = lookup(selectors, "launchLogo");
  const top = lookup(selectors, "launchTop");
  if (!logo || !top) return "";
  const target = `${overlay} ${top} ${logo}`;
  const image = `${target}:is(img),${target} img`;
  if (!settings.showLaunchLogo) return rule(image, "visibility:hidden!important;");
  const box = logoBounds(settings.launchLogoSize, 48, 85, 28);
  const size = `width:${box.width}!important;height:${box.height}!important;max-width:100%!important;max-height:100%!important;min-width:0!important;min-height:0!important;`;
  return (
    rule(
      `${target}:not(img):has(img)`,
      `${size}display:flex!important;align-items:center!important;justify-content:center!important;flex:0 1 auto!important;box-sizing:border-box;`,
    ) +
    rule(
      image,
      `${size}display:block!important;object-fit:contain!important;object-position:center!important;`,
    )
  );
}

/** Scope geometry to a verified header/overview sibling structure. */
export function detailAndLaunchCss(
  settings: Settings,
  selectors: RoleSelectors,
  frost: FrostPolicy = "native-surfaces",
): string {
  const q = (role: Role): string => lookup(selectors, role);
  const inner = q("detailInner");
  const header = q("detailHeader");
  const overview = q("detailOverview");
  const launch = q("launch");
  const top = q("detailTopCapsule");
  const layout =
    inner && header && overview && top
      ? `${SCOPE} ${inner}:has(> ${header}):has(> ${overview})`
      : "";
  const scoped = (role: Role, body: string, parent = SCOPE): string => {
    const selector = q(role);
    return selector && parent ? rule(`${parent} ${selector}`, body) : "";
  };
  let css = "";
  if (settings.gameDetails) {
    css += scoped("detailScroll", "background:var(--ff-glass-solid) !important;");
    css += scoped("detailRoot", "background:transparent !important; color:var(--ff-text);");
    css += scoped("detailStats", "color:var(--ff-muted) !important;");
    css += scoped("detailPlaybar", panelGlass(frost));
    css += scoped("detailPlaySection", panelGlass(frost));
    if (settings.cleanDetails && layout && q("detailPlaySection") && q("detailBody")) {
      const clean = launch ? `${layout}:not(:has(> ${launch}))` : layout;
      css += rule(
        clean,
        "--ff-dock-overlap:6vh; --ff-detail-default-controls:calc(48px + 2 * clamp(10px,1.5vw,24px) + 2px); --ff-art-height:clamp(28vh,calc(100vh - var(--basicui-footer-height,40px) - max(8px,1.2vh) - var(--ff-detail-art-top,0px) - var(--ff-detail-controls-height,var(--ff-detail-default-controls)) + var(--ff-dock-overlap)),96vh); position:relative;",
      );
      css += rule(`${clean} > ${header}`, "position:relative; z-index:auto !important;");
      css += scoped(
        "detailTopCapsule",
        "height:var(--ff-art-height) !important; max-height:none !important; transition-property:none!important; position:relative; z-index:0 !important;",
        `${clean} > ${header}`,
      );
      css += scoped(
        "detailTopScrim",
        "background:linear-gradient(180deg,rgba(12,14,20,.38),transparent 47%) !important;",
        clean,
      );
      css += scoped(
        "detailLogoRegion",
        "height:calc(100% - var(--ff-dock-overlap) * 1.4 - var(--ff-hltb-clearance,0px)) !important;",
        clean,
      );
      css += scoped("detailTitle", "filter:drop-shadow(0 5px 16px rgba(0,0,0,.55));", clean);
      css += gameLogoCss(settings, `${clean} > ${header} ${top}`, selectors);
      css += rule(
        `${clean} > ${overview}`,
        "position:relative; z-index:1; margin-top:calc(-1 * var(--ff-dock-overlap)) !important; background:transparent !important;",
      );
      css += scoped(
        "detailPlaySection",
        "margin-inline:clamp(16px,3vw,64px) !important; width:auto !important; padding:clamp(10px,1.5vw,24px) !important;",
        clean,
      );
      // HLTB Default loads asynchronously. Its row belongs immediately above
      // the dock, but must not change the hero canvas or the dock's position.
      // Keep the native wrapper/row and make the row an overlay; measure only
      // its independent height to clear the native logo. Clean/Store unchanged.
      const hltbBar = ".hltb-info:not(.hltb-info-clean,.hltb-info-clean-default)";
      const hltbRoot = `${clean} > ${header} ~ #hltb-for-deck:has(~ ${overview}):has(> ${hltbBar})`;
      css += rule(
        `${clean}:has(> ${header} ~ #hltb-for-deck > ${hltbBar}):has(> #hltb-for-deck ~ ${overview})`,
        "--ff-hltb-clearance:var(--ff-detail-hltb-height,0px);",
      );
      css += rule(
        `${clean}:has(> ${header} ~ #hltb-for-deck > .hltb-info-absolute):has(> #hltb-for-deck ~ ${overview})`,
        "--ff-hltb-clearance:var(--ff-detail-hltb-height,0px);",
      );
      css += rule(
        hltbRoot,
        "position:relative!important;z-index:2;height:0!important;min-height:0!important;max-height:0!important;padding-block:0!important;margin-block:0!important;overflow:visible!important;",
      );
      css += rule(
        `${hltbRoot} > ${hltbBar}`,
        "position:absolute!important;top:auto!important;bottom:calc(var(--ff-dock-overlap) + 6px)!important;inset-inline:clamp(16px,3vw,64px)!important;width:auto!important;margin:0!important;box-sizing:border-box;border-radius:var(--ff-radius);background:var(--ff-glass)!important;border-color:var(--ff-border);color:var(--ff-text);",
      );
      css += rule(`${hltbRoot} > ${hltbBar} > ul`, "flex-wrap:wrap;row-gap:6px;");
      // Anchor the decorative cue to the actual dock, not the overview's
      // full scrollable contents. Relative positioning preserves normal flow.
      const dock = `${clean} > ${overview} ${q("detailPlaySection")}`;
      css += rule(dock, "position:relative;");
      const cue = `${dock}::before`;
      css += rule(
        cue,
        'content:"";position:absolute;z-index:3;bottom:5px;left:50%;width:10px;height:10px;transform:translateX(-50%) rotate(45deg);border-right:2px solid var(--ff-text);border-bottom:2px solid var(--ff-text);opacity:.75;pointer-events:none;',
      );
      if (!settings.reducedEffects)
        css += `@media(prefers-reduced-motion:no-preference){@keyframes ffDetailCaret{0%,100%{transform:translate(-50%,-3px) rotate(45deg);opacity:.65}50%{transform:translate(-50%,1px) rotate(45deg);opacity:1}}${cue}{animation:ffDetailCaret 1.8s ease-in-out infinite;}}\n`;
      css += scoped("detailActionRow", "gap:clamp(8px,1.4vw,24px); flex-wrap:wrap;", clean);
      css += scoped("detailButtons", "gap:clamp(6px,.7vw,14px);", clean);
      const row = q("detailActionRow"),
        buttons = q("detailButtons"),
        cloud = q("detailCloud"),
        root = q("detailRoot");
      if (row && buttons && cloud && root) {
        // Only hide the native source after the native React dock button has mounted.
        css += rule(
          `${clean} ${root}:has(.ff-cloud-slot .ff-cloud-button) > ${cloud}[data-ff-cloud-source]`,
          "display:none!important;",
        );
        css += rule(
          `${clean} ${row} > ${buttons}`,
          "gap:8px!important;flex-wrap:wrap;justify-content:flex-end;min-width:0;",
        );
        css += rule(`${clean} .ff-cloud-anchor`, "display:none!important;");
        css += rule(
          `${clean} .ff-cloud-slot`,
          "display:flex;align-items:center;min-width:0;flex:0 1 auto;",
        );
        css += rule(
          `${clean} .ff-cloud-slot .ff-cloud-button.ff-cloud-button`,
          "display:flex!important;align-items:center;justify-content:center;gap:.45em;min-height:48px;max-width:220px;width:auto!important;padding:8px 12px!important;white-space:normal!important;line-height:1.2!important;border-radius:calc(var(--ff-radius)*.55)!important;",
        );
        css += rule(
          `${clean} .ff-cloud-label`,
          "font-size:.8em;min-width:0;overflow-wrap:anywhere;text-align:start;",
        );
        css += rule(`${clean} .ff-cloud-button svg`, "flex:none;");
        // Unknown client structures retain native Cloud Status, with full text.
        css += rule(
          `${clean} ${root} > ${cloud}:not([data-ff-cloud-source])`,
          "margin:4px auto!important;max-width:90%!important;white-space:normal!important;overflow:visible!important;",
        );
      }
      // The native tab group remains present and scrollable; it isn't a replacement page.
      css += scoped(
        "detailBody",
        "margin-top:clamp(22px,5vh,64px) !important; padding-inline:clamp(16px,3vw,64px); background:transparent !important;",
        clean,
      );
    }
  }
  // Independent of launch tint and cinematic mode; the actual native content
  // stays mounted. Hide only the controller overview and its decorative dividers.
  if (settings.hideLaunchController && launch) {
    const screen = `${SCOPE} ${launch}`;
    css += rule(screen, "--controls-overview-height:0px!important;");
    css += scoped("launchControls", "display:none !important;", `${screen} >`);
    if (q("launchTop"))
      css += scoped("launchDivider", "display:none !important;", `${screen} > ${q("launchTop")} >`);
    if (q("launchBody"))
      css += scoped(
        "launchDivider",
        "display:none !important;",
        `${screen} > ${q("launchBody")} >`,
      );
  }
  if (!settings.launch || !launch) return css;

  css += rule(
    `${SCOPE} ${launch}`,
    "background:linear-gradient(180deg,rgba(9,11,17,.22),rgba(9,11,17,.14) 43%,rgba(9,11,17,.74)) !important; backdrop-filter:none !important;",
  );
  css += scoped(
    "launchStatus",
    `background:rgba(var(--ff-glass-rgb),.78)!important;backdrop-filter:${panelBlur(frost)};border:1px solid var(--ff-border);border-radius:var(--ff-radius);padding:clamp(12px,1.8vw,26px) !important;text-align:center;width:min(68vw,640px);max-width:100%;margin-inline:auto;`,
    `${SCOPE} ${launch}`,
  );
  if (!settings.cinematicLaunch || !layout) return css;

  const active = `${layout}:has(> ${launch})`;
  const overlay = `${active} > ${launch}`;
  css += scoped(
    "detailTopCapsule",
    "height:100vh !important; max-height:none !important; z-index:0 !important;",
    `${active} > ${header}`,
  );
  css += scoped("detailArt", "opacity:1 !important;", `${active} > ${header}`);
  css += scoped("detailTitle", "visibility:hidden !important;", `${active} > ${header}`);
  css += rule(
    `${active} > ${overview}`,
    "visibility:hidden !important; pointer-events:none !important;",
  );
  css += rule(overlay, "z-index:4 !important; justify-content:center !important;");
  css += scoped(
    "launchTop",
    "transform:none !important; flex:1 1 auto !important; justify-content:center !important; align-items:center !important;",
    overlay,
  );
  css += scoped(
    "launchLogo",
    "max-width:min(65vw,760px); filter:drop-shadow(0 4px 18px #0008);",
    overlay,
  );
  css += launchLogoCss(settings, overlay, selectors);
  css += scoped(
    "launchBody",
    "transform:none !important; flex:0 1 auto !important; width:100%; margin:0 auto clamp(22px,7vh,80px) !important;",
    overlay,
  );
  // Optional controller illustration only; status, errors, skip and resolution notices remain native.
  css += scoped("launchControls", "display:none !important;", overlay);
  css += scoped("launchDivider", "display:none !important;", overlay);
  return css;
}

export function sideMenuCss(
  settings: Settings,
  selectors: RoleSelectors,
  frost: FrostPolicy = "native-surfaces",
): string {
  const q = (role: Role): string => lookup(selectors, role);
  const root = q("steamMenuRoot");
  const item = q("menuItem");
  const selected = q("menuSelected");
  const dot = q("menuIndicator");
  const blur = q("sideMenuBlur");
  const dim = q("sideMenuDim");
  // Steam already measures the bottom footer and publishes its live height on
  // the main GamepadUI root. Retain the native 40px reservation when hidden or
  // unavailable, and let Steam resize its own BrowserViews on native renders.
  const footer = "max(40px,var(--gamepadui-current-footer-height,40px))";
  let css = "";
  if (settings.menus) {
    if (root) css += rule(`${SCOPE} ${root}`, "background:transparent !important;");
    const column = q("steamNavColumn"),
      collapsed = q("steamNavCollapsed"),
      vr = q("steamNavVR"),
      row = q("steamNavRow"),
      labels = q("steamNavLabel"),
      separator = q("steamNavSeparator"),
      host = q("steamNavHost"),
      fullHost = q("steamNavFullHost"),
      open = q("steamNavOpen");
    if (root && column && collapsed && vr && row && item && host && fullHost && open) {
      // Steam measures the native host's rectangle and sets the BrowserView
      // bounds when opening/closing. Widen both host and expanded navigation;
      // never resize the full-screen running-app host or compact/VR column.
      const nav = `${SCOPE} ${root} ${column}[role=menu]:not(${collapsed},${vr})`;
      css += rule(
        `${SCOPE} ${host}:not(${fullHost})`,
        // The child menu reserves 40px internally and cannot inherit variables
        // from its separate document. Subtract only the extra footer height
        // in its native host so its card ends at the actual footer.
        `width:260px!important;max-width:100%;height:calc(100% - (${footer} - 40px))!important;`,
      );
      css += rule(
        nav,
        "margin-left:0!important;width:260px!important;max-width:100%;border-radius:0 var(--ff-radius) var(--ff-radius) 0!important;",
      );
      // Embedded navigation shares the main document, so use the measured
      // footer directly rather than compensating at a BrowserView host.
      css += rule(
        `${SCOPE}[data-ff-window="main"] ${root} ${column}[role=menu]:not(${collapsed},${vr})`,
        `height:calc(100% - var(--basicui-header-height,40px) - ${footer})!important;margin-bottom:${footer}!important;`,
      );
      // Use the column's actual width as the closed slide distance (native
      // transition timings and open transform remain untouched).
      css += rule(`${nav}:not(${open})`, "transform:translateX(-100%)!important;");
      css += rule(`${nav} ${row}`, "width:100%!important;");
      // Retain the former absolute icon/label position and logo size.
      css += rule(`${nav} ${item}`, "padding-left:24px!important;");
      css += rule(`${nav}::before`, "max-width:182.4px;");
      // Expanded Steam navigation and the Power menu use the same flat rows.
      // Preserve the native active-route dot, icons, dimensions and navigation.
      css += rule(`${nav} ${item}${item}`, "border-radius:0!important;box-shadow:none!important;");
      css += rule(
        `${nav} ${item}${item}:is(.gpfocus,:focus)`,
        "background:var(--ff-focus-fill)!important;color:var(--ff-focus-text)!important;box-shadow:none!important;",
      );
      if (labels)
        css += rule(
          `${nav} ${item}:is(.gpfocus,:focus) ${labels}`,
          "color:var(--ff-focus-text)!important;",
        );
      if (separator)
        css += rule(
          `${nav} ${separator}`,
          "background:linear-gradient(90deg,transparent,rgba(var(--ff-accent-rgb),.33),transparent)!important;height:1px!important;",
        );
    }
    if (item) {
      css += rule(
        `${SCOPE} ${item}`,
        "background:transparent !important; border-radius:calc(var(--ff-radius)*.65) !important;",
      );
      if (selected)
        css += rule(
          `${SCOPE} ${item}${selected}`,
          "background:rgba(var(--ff-accent-rgb),.28) !important;",
        );
      css += rule(
        `${SCOPE} ${item}:is(.gpfocus,:focus)`,
        "background:color-mix(in srgb,var(--ff-accent) 55%,white) !important; color:var(--ff-focus-text) !important; box-shadow:0 0 0 2px #fff9 !important;",
      );
    }
    if (dot) css += rule(`${SCOPE} ${dot}`, "background:var(--ff-accent) !important;");
  }
  if (settings.qam) {
    const host = q("qamHost"),
      embedded = q("qamEmbedded"),
      inGame = q("qamInGame"),
      keyboard = q("qamKeyboard");
    if (host && embedded && inGame && keyboard) {
      // The normal QAM host is positioned between header and footer. The
      // native in-game/keyboard variants have their own positioning rules.
      const normal = `${SCOPE} ${host}:not(${inGame},${keyboard})`;
      css += rule(normal, `bottom:${footer}!important;`);
      css += rule(
        `${normal}${embedded}`,
        `height:calc(100% - var(--basicui-header-height,40px) - ${footer})!important;`,
      );
    }
  }
  if (settings.menus || settings.qam) {
    if (frost === "native-surfaces") {
      // The renderer already supplies the full-screen blur/dim element.
      // Never allocate a filter on an invisible scrim, including blur(0).
      const scrim = q("sideMenuScrim");
      const visible = q("sideMenuVisible");
      if (scrim && blur && visible) {
        const native = `${scrim}${blur}`;
        css += rule(
          `${SCOPE} ${native}`,
          "backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
        );
        css += rule(
          `${SCOPE} ${native}${visible}`,
          `backdrop-filter:${nativeBlur(settings)}!important;`,
        );
        // Native modal scrim takes over when a modal is active, even when
        // Steam retains a previously opened side view behind the modal.
        if (settings.menus) {
          const standalone = standaloneContext(selectors);
          const front = [
            ".FullModalOverlay.GamepadMode > .ModalOverlayContent.active:not(.ModalOverlayBackground)",
            standalone?.marker,
          ]
            .filter(Boolean)
            .join(",");
          css += rule(
            `${SCOPE}:has(${front}) ${native}${visible}`,
            "backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
          );
        }
      }
    } else {
      // The host document can actually sample the artwork behind the side menu.
      if (blur)
        css += rule(
          `${SCOPE} ${blur}`,
          "backdrop-filter:blur(var(--ff-blur)) saturate(var(--ff-saturation)) !important;",
        );
      // Steam keeps the full-screen scrims mounted with opacity:0 while
      // closed. Use the verified native visibility class; no JS observer or
      // route timing is needed. Active scrims retain their exact original blur.
      if (frost !== "full" && blur) {
        const scrim = q("sideMenuScrim");
        const visible = q("sideMenuVisible");
        if (scrim && visible)
          css += rule(
            `${SCOPE} ${scrim}${blur}:not(${visible})`,
            "backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
          );
        else if (frost === "overlay-only")
          css += rule(
            `${SCOPE} ${blur}`,
            "backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
          );
      }
    }
    if (dim) css += rule(`${SCOPE} ${dim}`, "background:rgba(10,12,18,.28) !important;");
  }
  // Browser-view renderers have their own document, not the host's backdrop.
  for (const [enabled, name] of [
    [settings.menus, "menu"],
    [settings.qam, "qam"],
  ] as const) {
    if (enabled) {
      const window = `${SCOPE}[data-ff-window="${name}"]`;
      css += rule(
        `${window}, ${window} body, ${window} #browserview_target`,
        "background:transparent !important;",
      );
    }
  }
  return css;
}

/** Only the native backdrop and transparent positioning wrappers of active
 * Gaming Mode modals are restyled. Actual pages, inactive modals and
 * deliberately opaque transitions (lock, suspend, shutdown fade) keep their
 * native surfaces. Context menus already supply their own full-screen scrim. */
export function modalBackdropCss(
  settings: Settings,
  selectors: RoleSelectors,
  frost: FrostPolicy = "native-surfaces",
): string {
  if (!settings.menus) return "";
  const position = lookup(selectors, "powerModalPosition");
  const settingsRoots = [lookup(selectors, "settingsRoot"), lookup(selectors, "settingsPagedRoot")]
    .filter(Boolean)
    .join(",");
  const context = ".BasicUIContextMenu";
  const confirmation = ".DialogContent.GenericConfirmDialog";
  const markers = [context, confirmation, ".DialogContent[role=dialog]", position]
    .filter(Boolean)
    .join(",");
  const modalChild = ".ModalOverlayContent.active:not(.ModalOverlayBackground)";
  // CSS does not support nested :has(), so match the active native layer and
  // a recognized descendant in a single relative selector. Exclude any
  // actual paged Settings surface in the active layer at the overlay level.
  const activeMarkers = [
    `> ${modalChild} :is(${markers})`,
    ...(position ? [`> ${modalChild}${position}`] : []),
  ].join(",");
  const settingGuard = settingsRoots
    ? `:not(:has(> ${modalChild} :is(${settingsRoots}),> ${modalChild}:is(${settingsRoots})))`
    : "";
  const overlay = `${SCOPE} .FullModalOverlay.GamepadMode:has(${activeMarkers})${settingGuard}`;
  const layer = `${overlay} > ${modalChild}`;
  const background = `${overlay} > .ModalOverlayBackground`;
  const clear =
    "background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:none!important;border-color:transparent!important;";
  const hostFrost =
    frost === "native-surfaces"
      ? `background:rgba(10,12,18,.28)!important;backdrop-filter:${nativeBlur(settings)}!important;`
      : "background:rgba(10,12,18,.28)!important;backdrop-filter:blur(var(--ff-blur)) saturate(var(--ff-saturation))!important;-webkit-backdrop-filter:blur(var(--ff-blur)) saturate(var(--ff-saturation))!important;";
  let css = rule(overlay + "," + layer + (position ? `,${layer} ${position}` : ""), clear);
  css += rule(background, hostFrost);
  if (frost === "native-surfaces") {
    // Steam can render a standalone context beside a hidden modal overlay.
    // Only that real, populated context may supply a fallback frost; when
    // embedded in a modal it inherits the native background scrim instead.
    const contextRoot = lookup(selectors, "contextModal");
    const standalone = standaloneContext(selectors);
    if (contextRoot)
      css += rule(
        `${SCOPE} ${context}${contextRoot}`,
        "background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
      );
    if (standalone) {
      css += rule(`${SCOPE} ${standalone.root}`, hostFrost);
      // A context opened over an existing dialog is the frontmost surface.
      // Keep the underlying dim/tint and never retain a second live blur.
      const activeBackdrop = `${SCOPE}:has(${standalone.marker}) .FullModalOverlay.GamepadMode > .ModalOverlayBackground`;
      css += rule(
        activeBackdrop,
        "backdrop-filter:none!important;-webkit-backdrop-filter:none!important;",
      );
    }
  } else {
    // BasicUIContextMenu is a full-screen overlay, usually rendered separately
    // from FullModalOverlay. If it is inside an active modal, use its scrim
    // instead of stacking two dim/blur layers. Inactive Power menus must never
    // suppress the scrim of a newly opened confirmation.
    css += rule(`${SCOPE} ${context}`, hostFrost);
    css += rule(`${overlay}:has(> ${modalChild} ${context}) > .ModalOverlayBackground`, clear);
  }
  // Keep the confirmation card itself readable using the same glass material.
  // This rule is confined to modal confirmations, never the Settings page.
  css += rule(
    `${layer} ${confirmation}`,
    panelGlass(frost) +
      "background:linear-gradient(145deg,rgba(var(--ff-accent-rgb),.12),transparent 70%),var(--ff-glass)!important;",
  );
  return css;
}

/** Power is the native localized context menu, not a replacement dialog. Only
 * its marked instance is flattened into the same single material as Steam Menu. */
export function powerMenuCss(
  settings: Settings,
  selectors: RoleSelectors,
  frost: FrostPolicy = "native-surfaces",
): string {
  if (!settings.menus) return "";
  const q = (role: Role) => lookup(selectors, role);
  const container = q("contextContainer"),
    contents = q("contextContents"),
    item = q("contextItem"),
    focus = q("contextFocus"),
    separator = q("contextSeparator"),
    heading = q("contextHeader");
  if (!container || !contents || !item || !focus || !heading) return "";
  const modal = `${SCOPE} .BasicUIContextMenu[data-ff-power-menu]`;
  const panel = `${modal} > ${container}`;
  const list = `${panel} > ${contents}`;
  const row = `${list} ${item}${item}`;
  let css = "";
  css += rule(
    panel + container,
    panelGlass(frost) +
      "background:linear-gradient(145deg,rgba(var(--ff-accent-rgb),.12),transparent 70%),var(--ff-glass)!important;overflow:hidden!important;",
  );
  // The old styling applied glass to both layers; native first/last margins
  // left a big empty border around Power. The inner list now has no material.
  css += rule(
    list + contents,
    "background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;padding-block:6px!important;box-sizing:border-box;",
  );
  css += rule(`${list} > :first-child,${list} > :last-child`, "margin-block:0!important;");
  css += rule(
    row,
    "background:transparent!important;border-radius:0!important;box-shadow:none!important;color:var(--ff-muted)!important;min-height:48px;box-sizing:border-box;",
  );
  css += rule(
    `${row}:is(${focus},.gpfocus,:focus-visible)`,
    "background:var(--ff-focus-fill)!important;color:var(--ff-focus-text)!important;box-shadow:none!important;",
  );
  if (separator)
    css += rule(
      `${list} ${separator}`,
      "background:linear-gradient(90deg,transparent,rgba(var(--ff-accent-rgb),.33),transparent)!important;border:none!important;min-height:1px!important;height:1px!important;",
    );
  css += rule(`${modal} > ${heading}`, "color:var(--ff-text)!important;");
  return css;
}

/** Native non-Power gamepad context menus (including games' Select menu).
 * A submenu is a sibling list within the same positioning container. Styling
 * that outer container as glass as well creates a second opaque/blurred panel.
 * Keep layout, scroll, native submenu overlap, icon and button handlers intact.
 */
export function gameContextMenuCss(
  settings: Settings,
  selectors: RoleSelectors,
  frost: FrostPolicy = "native-surfaces",
): string {
  if (!settings.menus) return "";
  const container = lookup(selectors, "contextContainer"),
    contents = lookup(selectors, "contextContents"),
    item = lookup(selectors, "contextItem"),
    focus = lookup(selectors, "contextFocus");
  if (!container || !contents || !item || !focus) return "";
  const modal = `${SCOPE} .BasicUIContextMenu:not([data-ff-power-menu])`;
  const outer = `${modal} > ${container}`;
  const panel = `${outer} > ${contents}`;
  const row = `${panel} ${item}${item}`;
  const enabled = ":not(.disabled,.Disabled,[aria-disabled=true],:disabled)";
  return (
    rule(
      outer + container,
      "background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;",
    ) +
    rule(
      panel + contents,
      panelGlass(frost) +
        "background:linear-gradient(145deg,rgba(var(--ff-accent-rgb),.12),transparent 70%),var(--ff-glass)!important;filter:none!important;padding-block:6px!important;",
    ) +
    rule(`${panel} > :first-child,${panel} > :last-child`, "margin-block:0!important;") +
    rule(
      row,
      "background:transparent!important;border-radius:0!important;box-shadow:none!important;",
    ) +
    rule(`${row}${enabled}:not(.menuChecked)`, "color:var(--ff-muted)!important;") +
    rule(
      `${row}${enabled}:is(${focus},.gpfocus,:focus-visible)`,
      "background:var(--ff-focus-fill)!important;color:var(--ff-focus-text)!important;box-shadow:none!important;",
    )
  );
}
