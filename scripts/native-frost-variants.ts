// Generate before/after CSS for the browser regression runner. No client assets.
import { writeFileSync, readFileSync } from "node:fs";
import { nativeCss, tokensCss } from "../src/theme/styles";
import { normalizeSettings } from "../src/settings";
import { resolveRoles } from "../src/theme/discovery";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";
const roles = resolveRoles(
  {
    classMap: [
      {
        GamepadTabbedPage: "zlF-Nsad4p4-",
        TabRow: "JeCIcIztz4Q-",
        TabHeaderRowWrapper: "k18sWxCDbgs-",
      },
    ],
  },
  VERIFIED_STAMP,
);
const logo =
  "data:image/svg+xml;base64," + readFileSync("assets/Bazzite_Color_Long.svg").toString("base64");
const result = [];
for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
  for (const [label, overrides] of [
    ["normal", {}],
    ["reduced", { reducedEffects: true }],
    ["zero", { blur: 0 }],
  ] as const) {
    const settings = normalizeSettings({ accent, ...overrides });
    result.push({
      accent,
      label,
      enabled: label === "normal",
      before: tokensCss(settings) + nativeCss(settings, roles, logo, "full"),
      after: tokensCss(settings) + nativeCss(settings, roles, logo),
    });
  }
}
writeFileSync(process.argv[2]!, JSON.stringify(result));
