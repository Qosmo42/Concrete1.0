/** Reconstruct the 0.5.8 selectors for benchmarking against the patched output.
 * This does not run in Decky; the legacy selector construction is local testing only.
 */
import { writeFileSync } from "node:fs";
import { resolveRoles, ROLES, type Role, type RoleSelectors } from "../src/theme/discovery";
import { nativeCss, tokensCss } from "../src/theme/styles";
import { normalizeSettings } from "../src/settings";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";
const roles = resolveRoles({}, VERIFIED_STAMP);
const indexed = {} as RoleSelectors;
const old = {} as RoleSelectors;
for (const role of Object.keys(ROLES) as Role[]) {
  const spec = ROLES[role] as { legacy?: string[]; semantic?: string[] };
  const fallback = [
    ...(spec.legacy ?? []).map((prefix) => '[class*="' + prefix + '_"],[class~="' + prefix + '"]'),
    ...(spec.semantic ?? []),
  ];
  indexed[role] = { resolved: roles[role].resolved, fallback };
  old[role] = {
    resolved: roles[role].resolved.map((value) => {
      // Resolve only the restricted ASCII class identifiers used by discovery.
      const token = value
        .slice(1)
        .replace(/^(-?)\\3(\d) /, "$1$2")
        .replace(/^\\-$/, "-");
      return '[class~="' + token + '"]';
    }),
    fallback,
  };
}
const settings = normalizeSettings({});
const css = (mapped: RoleSelectors) => tokensCss(settings) + nativeCss(settings, mapped);
writeFileSync(
  process.argv[2]!,
  JSON.stringify({
    none: "",
    old: css(old),
    indexed: css(indexed),
    patched: css(roles),
  }),
);
