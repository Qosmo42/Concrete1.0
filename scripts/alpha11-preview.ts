/** Original fixture layout checks for Alpha 11. Run with a local Steam CSS extraction.
 * Usage: node --import tsx scripts/alpha11-preview.ts CLIENT_DIR OUTPUT_DIR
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
const logo =
  "data:image/svg+xml;base64," + readFileSync("assets/Bazzite_Color_Long.svg").toString("base64");

const fixture = `
html,body {margin:0; height:100%; width:100%; background:#161924;color:#fff;overflow:hidden;}
html {--basicui-header-height:40px;--basicui-footer-height:40px;--gamepadui-current-footer-height:40px;--gamepadui-header-opacity:1}
#scene {position:absolute;inset:0;overflow:hidden;}
#header{top:0} #footer{position:absolute;inset:auto 0 0;height:40px}
#header span {margin:0 16px}
#home {position:absolute;inset:0;}
#art,.fixture-picture {background:radial-gradient(ellipse at 70% 22%,#efbda8 0%,#8170a6 16%,transparent 49%),repeating-linear-gradient(115deg,transparent 0 64px,#e8b98b55 66px 69px,transparent 70px 115px),linear-gradient(145deg,#306d6c,#678ba0 39%,#443656 65%,#171b2b 90%)}
.fixture-picture {position:absolute;inset:0;}
.fixture-covers {display:flex;gap:12px;height:calc(clamp(128px,27vh,262px) + 82px);overflow:hidden}
.cover {height:clamp(128px,27vh,262px);border-radius:8px;background:linear-gradient(150deg,#d9b9ed,#472f6b 64%,#261b3a);display:grid;place-content:center;font-size:20px;font-weight:bold}
#label {line-height:20px;}
.fixture-game {width:clamp(100px,15vw,175px)}
.fixture-game.first{width:clamp(210px,34vw,560px)}
#menuhost {position:absolute;inset:0;z-index:3901;}
#power-overlay {position:absolute;inset:0;z-index:9000}
#power-underlay {position:absolute;inset:0}
#power-position {position:absolute;inset:40px 0; background:#282632}
#power-modal {inset:0}
`;
const header =
  '<div id="header" class="GamepadMode fWRX0yh9hj0-"><span>⌕　♟　89%　10:27 AM</span></div><div id="footer" class="_7byyHZsSfW4-">　MENU</div>';
const rowNames = [
  "Home",
  "Library",
  "Store",
  "Friends & Chat",
  "Media",
  "Downloads",
  "Settings",
  "Power",
];
const menu = `<div id="art" class="fixture-picture"></div><div id="scrim" class="_85W1mzCisHc- qvzarh029jY- halRySDxfH4- U-ZDWOhehX4-"></div><div id="menuhost" class="vmUN9Pgmwks-"><div id="sidebar" class="cTzdmBsj0u8- Hba2RJde8ao-" role="menu">${rowNames.map((name, i) => `<div class="kT2EQLNh0vw-"><div id="side-row-${i}" class="K8qCeOKfwRI- ${i === 0 ? "gpfocus WgvoAYtkUc0-" : ""}" role="menuitem"><span class="Ky5f7imkfko-">◆</span><span class="niyvQOS3y0E-">${name}</span></div></div>`).join("")}</div></div>`;
const powerItems = [
  "Sleep",
  "Shutdown",
  "Restart",
  "-",
  "Change Account",
  "Sign Out",
  "Restart Steam",
  "-",
  "Switch to Desktop",
  "-",
  "Cancel",
];
const power = `<div id="art" class="fixture-picture"></div><div id="power-overlay" class="AA-N6ZOc1so- GamepadMode FullModalOverlay"><div id="power-underlay" class="ModalOverlayContent ModalOverlayBackground"></div><div id="power-position" class="_4UYxIKgcQq4- ModalOverlayContent active"><div id="power-modal" class="BasicUIContextMenu _8DByIe8Ea8E-" data-ff-power-menu><div class="q3pFgCOI2yI-">Power</div><div id="power-panel" class="MTKb4J7AMgY-"><div id="power-list" class="OFr-eEHnljA-">${powerItems.map((name, i) => (name === "-" ? '<div class="kn3J3BWkqGc-"></div>' : `<div id="power-row-${i}" class="O19fZ13-A5w- ${i === 0 ? "I9gEZvVo2Eg- gpfocus" : i !== 10 ? "POMfRmARNdU-" : "Cancel"}">${name}</div>`)).join("")}</div></div></div></div></div>`;
const home = `<div id="home" class="TDMpZDgcBTU- BigArtMode" data-ff-native-home><div class="DaA-L7ruhkI-"><div class="Q6pMVWlnU08-"><div id="recent" class="l3JGrIrMK00-"><div id="art" class="Ii-H-52Dzjw-"><div class="fixture-picture"></div></div><div class="_4Lb5ZR7PF1g-"><div class="ErgydTLYErw-"><span class="y9ShD0nWsSA- X0jj5aqEB2M-">Recent games</span></div><div class="eOVDqb2TKgI- gpfocuswithin"><div class="fixture-covers">${["Ashen Vale", "Rising Dawn", "Lunar City", "Starlight", "Solstice", "Nightfall"].map((name, i) => `<div class="fixture-game fM-KufRuWbQ- ${i === 0 ? "first gpfocuswithin" : ""}"><div class="UkS643S252c- ${i === 0 ? "gpfocuswithin" : ""}"><div class="cover ${i === 0 ? "gpfocus" : ""}">${name}</div><div class="bxuznikjijI- ${i === 0 ? "JH7QSldt8Pw-" : ""}"><div id="${i === 0 ? "label" : ""}">${name}<br>Recent playtime</div></div></div></div>`).join("")}</div></div></div></div></div><div id="feed" class="tnXUD5b4-eI-"><div class="zlF-Nsad4p4-"><div class="k18sWxCDbgs-" style="text-align:center;padding-top:16px">WHAT'S NEW　　 FRIENDS　　 RECOMMENDED</div></div></div></div></div><div class="_-5HDHEcJvzI-"><div id="ring" class="bXqaBMkoZYQ-" ></div></div>`;

for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
  const settings = normalizeSettings({ accent });
  const css = tokensCss(settings) + nativeCss(settings, roles, logo);
  for (const [name, body] of Object.entries({ home, menu, power })) {
    writeFileSync(
      join(output, accent + "-" + name + ".html"),
      `<!doctype html><html data-frosted-fluorite data-ff-window="main" data-ff-branding><head><meta charset="utf-8"><style>${native}\n${fixture}</style><style id="ff-preview">${css}</style></head><body class="BasicUI gpfocuswithin"><main id="scene">${body}${header}</main><script>const ring=document.querySelector('#ring'), cover=document.querySelector('.cover.gpfocus');if(ring && cover){const rect=cover.getBoundingClientRect();Object.assign(ring.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});}</script></body></html>`,
    );
  }
}
