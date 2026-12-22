import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
const out = "../src/docxfoundry/assets/studio";
await mkdir(out, { recursive: true });
const result = await build({
  entryPoints: ["studio.tsx"],
  bundle: true,
  outdir: out,
  minify: true,
  metafile: true,
  legalComments: "inline",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile("index.html", out + "/index.html");
const notices = [];
for (const name of new Set(
  Object.keys(result.metafile.inputs)
    .filter((x) => x.startsWith("node_modules/"))
    .map((x) => x.split("/")[1]),
)) {
  for (const file of ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENSE-MIT.txt", "license"]) {
    try {
      notices.push(name + "\n" + (await readFile("node_modules/" + name + "/" + file, "utf8")));
      break;
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }
}
await writeFile(out + "/THIRD_PARTY.txt", notices.join("\n\n"));
