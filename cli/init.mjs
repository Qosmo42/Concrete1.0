// `promo-kit init`: create demo-video/promo/ skeleton (only missing files), never outside it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fail, KIT_DIR, log, rel } from "./context.mjs";

/** Is `dir` ignored by git in `root`? Falls back to reading .gitignore when git can't tell. */
export function isIgnored(root, dir) {
  const probe = path.join(path.relative(root, dir), "promo.config.ts");
  const r = spawnSync("git", ["check-ignore", "-q", probe], { cwd: root });
  if (r.status === 0) return true;
  if (r.status === 1) return false;
  const gi = path.join(root, ".gitignore");
  if (!fs.existsSync(gi)) return false;
  const top = path.relative(root, dir).split(path.sep)[0];
  return fs
    .readFileSync(gi, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .some((l) => [top, `${top}/`, `/${top}`, `/${top}/`].includes(l));
}

export function init(P) {
  const top = path.relative(P.root, P.promoDir).split(path.sep)[0];
  if (!isIgnored(P.root, P.promoDir)) {
    fail(
      `${top}/ is not gitignored in ${P.root}.\n` +
        `  The promo (and its renders) must stay out of the project's git history. Add it, then re-run:\n\n` +
        `    echo '${top}/' >> .gitignore\n`,
    );
  }
  const tpl = path.join(KIT_DIR, "templates/init");
  const created = [];
  const copy = (from, to) => {
    if (fs.existsSync(to)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    created.push(rel(P, to));
  };
  copy(path.join(tpl, "promo.config.ts"), P.configFile);
  copy(path.join(tpl, "FACTS.md"), path.join(P.promoDir, "FACTS.md"));
  copy(path.join(tpl, "STORYBOARD.md"), path.join(P.promoDir, "STORYBOARD.md"));
  copy(path.join(tpl, "scenes/README.md"), path.join(P.scenesDir, "README.md"));
  for (const d of [P.assetsDir, P.out]) {
    if (!fs.existsSync(d)) {
      fs.mkdirSync(d, { recursive: true });
      created.push(rel(P, d) + "/");
    }
  }
  log(created.length ? `created:\n${created.map((c) => `  ${c}`).join("\n")}` : `nothing to do: ${rel(P, P.promoDir)} already set up`);
  log(`\nnext: fill FACTS.md and STORYBOARD.md, write scenes/*.tsx, list them in promo.config.ts, then \`promo-kit render\``);
}
