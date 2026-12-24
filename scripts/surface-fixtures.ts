/**
 * Generate simplified, original fixtures against a locally extracted client.
 * Usage: node --import tsx scripts/surface-fixtures.ts CLIENT_DIR OUTPUT_DIR
 * Valve's CSS and original game art are not redistributed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { normalizeSettings } from "../src/settings";
import { resolveRoles } from "../src/theme/discovery";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";
import { nativeCss, tokensCss } from "../src/theme/styles";

const source = resolve(process.argv[2]!);
const output = resolve(process.argv[3]!);
mkdirSync(output, { recursive: true });
const settings = normalizeSettings({});
const css = tokensCss(settings) + nativeCss(settings, resolveRoles({}, VERIFIED_STAMP));
const fixtureCss = `
html,body {margin:0; width:100%; height:100%; background:#151720; color:#f6f3ff; font:18px sans-serif;}
#scene {position:relative; width:100%; height:100%; overflow:hidden;}
#art, .fixture-art {background:radial-gradient(ellipse at 70% 28%,#c0c6cb 0%,#707b93 14%,transparent 48%), repeating-linear-gradient(115deg,transparent 0 63px,#ebd5af42 64px 67px,transparent 68px 115px),linear-gradient(147deg,#2c706e,#688393 36%,#434f6d 52%,#141a2b 85%);}
.fixture-art {position:absolute;inset:0;}
#game-title {position:absolute;left:5vw;bottom:17vh;font-size:clamp(26px,5vw,72px);font-weight:bold;letter-spacing:-.04em;text-shadow:0 4px 14px #000b;}
#fixture-header {position:absolute;inset:0 0 auto;z-index:8;padding:12px 26px;background:#161b2560;display:flex;justify-content:space-between;}
#fixture-footer {position:absolute;inset:auto 0 0;z-index:8;padding:10px 26px;background:#161b25dd;}
#dock button {font:inherit; padding:10px 15px; border:0;}
.fixture-stat {font-size:16px;padding:0 12px;}
.fixture-tab {padding:12px;}
#scroll {height:100%;overflow-y:auto;}
#menu-host {position:absolute;inset:0;z-index:6;}
#qam-panel {width:320px;height:calc(100% - 80px);position:absolute;top:40px;right:0;padding:20px;box-sizing:border-box;gap:16px;}
#qam-panel button {margin:8px 0;}
.fixture-grid {display:grid;grid-template-columns:repeat(2,1fr);gap:14px;}
.fixture-button {padding:12px 26px;}
.fixture-home-card {display:flex;align-items:flex-end;padding:12px;font-weight:700;background:linear-gradient(var(--fixture-color),#151a29 80%);}
#results {display:none;}
`;
const header = '<div id="fixture-header"><span>Frosted Fluorite</span><span>12:30　◉</span></div>';
const footer = '<div id="fixture-footer">● Select　　　○ Back</div>';
const details = (launch: boolean): string => `
<div id="scroll" class="shMQ9aPAAXY-"><div class="aqfOaplliDM-">
<div class="tBc3IiNaaho- OyGUXCyow0Y-"><div id="hero" class="i9KcRmbfbvg-">
<div id="hero-art" class="rzNYjeGJ-u8- TsklQsuuuH0-"><div class="fixture-art"></div></div>
<div class="hNHwGI-JZlg-" id="game-title">ASHEN VALE</div></div></div>
<div id="overview" class="tDK2Pg6-zpk-"><div class="FxbXgQP6ze4-">
<div id="dock" class="XzQVNZx-stM-"><div class="wQlggxDDlMM-">
<div class="_1ZeidD2r-wo-"><div class="-hiWGIFEsJs- ylRSLFomuFU-"><button id="play" class="KdVXoRuMVqo- ucMtLnTJ6s4-">▶ Play</button></div></div>
<div class="XsaXvMN2zqk-"><button class="_6zRTHazBDxM- a2fZdFfqFXY-">⚙</button><button class="_6zRTHazBDxM- _9bDYflwE-1c-">★</button></div>
<div class="fixture-stat r-2mVh4ikSM-">LAST PLAYED<br>Yesterday</div><div class="fixture-stat DX26wbzR1iU-">PLAY TIME<br>24 hours</div>
</div></div><div class="_705czaYU-Ik-"><span class="P5EjdmRjmj0-">☁</span><span class="_3mmwkeZuHuQ-">Cloud saves up to date</span></div>
<div id="tabs" class="hKFZHHtKR24-"><div class="fixture-tab">Overview　　Achievements　　Game information</div><div class="fixture-tab">More game information remains below the fold.</div></div>
</div></div>
${launch ? '<div id="launch" class="TMbLxXO0hoY- _1lC2qAMndoI-"><div class="_9EruAXPiYy4-"><div class="b7oLKTf-hV0-"><div class="UKL249cYNxE-">ASHEN VALE</div></div></div><div id="controls" class="_51r-1jKj1wQ-">Controller illustration</div><div class="B5WZFwiBeeg-"><div id="status" class="D6t0gab-ikM-"><div id="status-text" class="J4sl4abULZw-">◌　Preparing to launch…</div><button class="DialogButton Secondary" id="skip">Skip</button></div></div></div>' : ""}
</div></div>`;
const menu = `<div id="art" class="fixture-art"></div><div id="scrim" class="_85W1mzCisHc- halRySDxfH4- U-ZDWOhehX4- qvzarh029jY-"></div>
<div id="menu-host" class="vmUN9Pgmwks-" role="application"><div id="menu-panel" class="cTzdmBsj0u8- Hba2RJde8ao-" role="menu">${["Home", "Library", "Store", "Friends & Chat", "Settings", "Power"].map((name, i) => `<div class="kT2EQLNh0vw-"><div role="menuitem" tabindex="0" class="K8qCeOKfwRI- ${i === 0 ? "WgvoAYtkUc0- gpfocus" : ""}"><span class="Ky5f7imkfko-" aria-hidden="true">◆</span><span class="niyvQOS3y0E-">${name}</span></div></div>`).join("")}</div></div>`;
const qam = `<div id="art" class="fixture-art"></div><div id="scrim" class="_85W1mzCisHc- halRySDxfH4- U-ZDWOhehX4- qvzarh029jY-"></div>
<div id="qam-panel" class="QC-urYkMmYw-"><strong>Quick settings</strong><span>Audio</span><input type="range"><span>Brightness</span><input type="range"><button id="primary" class="DialogButton Primary">Apply</button><button id="secondary" class="DialogButton Secondary">Back</button><button id="danger" class="DialogButton Destructive">Reset</button><button id="disabled" class="DialogButton Disabled" disabled>Unavailable</button></div>`;
const home = `<div class="TDMpZDgcBTU-" style="overflow:auto;height:100vh"><div class="l3JGrIrMK00-" style="height:88vh;display:flex;align-items:end"><div class="eOVDqb2TKgI-"><button class="fM-KufRuWbQ-" style="position:relative;width:18vw;height:32vh"><div class="UkS643S252c- fixture-home-card" style="position:absolute;inset:0;--fixture-color:#8571cb">Ashen Vale</div></button></div></div><div class="tnXUD5b4-eI-"><button>What's New</button></div></div>`;
const probe = `<script>
onload=()=>{const ids=["hero","hero-art","overview","dock","tabs","play","launch","status","status-text","controls","skip","scrim","menu-panel","qam-panel","primary","secondary","danger","disabled","shelf"];const result={viewport:[innerWidth,innerHeight]};for(const id of ids){const e=document.getElementById(id);if(!e)continue;const c=getComputedStyle(e),r=e.getBoundingClientRect();result[id]={rect:[r.x,r.y,r.width,r.height].map(Math.round),background:c.backgroundColor,image:c.backgroundImage,blur:c.backdropFilter,visibility:c.visibility,display:c.display,opacity:c.opacity,color:c.color};}document.getElementById("results").textContent=JSON.stringify(result);};
</script>`;
for (const [name, body] of Object.entries({
  detail: details(false),
  launch: details(true),
  menu,
  qam,
  home,
})) {
  const html = `<!doctype html><html data-frosted-fluorite><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(join(source, "css/ui.css"))}"><link rel="stylesheet" href="${pathToFileURL(join(source, "css/dialogs.css"))}"><style>${fixtureCss}</style><style id="ff-preview">${css}</style></head><body class="BasicUI"><main id="scene">${body}${header}${footer}</main><pre id="results"></pre>${probe}</body></html>`;
  writeFileSync(join(output, name + ".html"), html);
}
