/** Local browser fixture for the active Gaming Mode modal overlay.
 * Usage: node --import tsx scripts/beta2-modal-preview.ts CLIENT_DIR OUTPUT_DIR
 * The external Steam styles are read locally and not shipped with the plugin.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tokensCss, nativeCss } from "../src/theme/styles";
import { normalizeSettings } from "../src/settings";
import { resolveRoles } from "../src/theme/discovery";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";

const client = resolve(process.argv[2]!);
const output = resolve(process.argv[3]!);
mkdirSync(output, { recursive: true });
const native = ["ui.css", "dialogs.css", "modals.css"]
  .map((file) => readFileSync(join(client, "css", file), "utf8"))
  .join("\n");
const roles = resolveRoles({}, VERIFIED_STAMP);
const sample = `
html,body{width:100%;height:100%;margin:0;background:#121520;color:white;overflow:hidden}
html{--basicui-header-height:40px;--gamepadui-current-footer-height:40px}
#art{position:absolute;inset:0;background:radial-gradient(ellipse at 68% 27%,#e5c3a0 0%,#7d70a5 25%,transparent 48%),repeating-linear-gradient(115deg,transparent 0 64px,#be9a7855 66px 69px,transparent 70px 115px),linear-gradient(145deg,#306d6c,#678ba0 39%,#443656 65%,#171b2b 90%)}
#overlay,#scrim,#active,#inactive{position:absolute;inset:0}
#overlay,#active,#position{background:#272839}
#inactive{display:none}
#settings-page{position:absolute;inset:40px 0;height:auto}
#art .cover{position:absolute;left:5vw;bottom:15vh;width:30vw;height:23vh;background:linear-gradient(135deg,#c4b8df,#48356e);border-radius:10px}
`;
const body = `<div id="art"><div class="cover"></div></div>
<div id="overlay" class="AA-N6ZOc1so- FullModalOverlay GamepadMode">
  <div id="scrim" class="ModalOverlayContent ModalOverlayBackground"></div>
  <div id="inactive" class="ModalOverlayContent inactive"><div class="BasicUIContextMenu" data-ff-power-menu></div></div>
  <div id="active" class="ModalOverlayContent active"></div>
</div>`;
for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
  for (const reducedEffects of [false, true]) {
    const settings = normalizeSettings({ accent, reducedEffects });
    const css = tokensCss(settings) + nativeCss(settings, roles, "", "full");
    writeFileSync(
      join(output, `${accent}-${reducedEffects ? "reduced" : "normal"}.html`),
      `<!doctype html><html data-frosted-fluorite data-ff-window="main"><head><meta charset="utf-8"><style>${native}\n${sample}</style><style id="ff-preview">${css}</style></head><body class="BasicUI">${body}</body></html>`,
    );
  }
}
