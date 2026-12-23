import { build } from "esbuild";
import fs from "node:fs";
fs.mkdirSync("dist", { recursive: true });
let { outputFiles: files } = await build({
  entryPoints: ["src/app.tsx"],
  bundle: true,
  minify: true,
  loader: { ".woff2": "dataurl" },
  write: false,
  outfile: "dist/app.js",
  legalComments: "inline",
});
const notices = [
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "papaparse",
  "qrcode.react",
  "jsqr",
  "@fontsource/dm-sans",
  "@fontsource/young-serif",
]
  .map(
    (pkg) =>
      pkg + "\n" + fs.readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"),
  )
  .join("\n\n");
fs.writeFileSync("THIRD_PARTY.txt", notices);
const style = files.find((f) => f.path.endsWith(".css")).text;
const js = files
  .find((f) => f.path.endsWith(".js"))
  .text.replaceAll("</script", "<\\/script");
fs.writeFileSync(
  "dist/index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Baithak · Shaadi Seating Solver</title><style>' +
    style +
    '</style><body><div id="root"></div><script>window.SHAADI_API=' +
    JSON.stringify(process.env.API_URL || "") +
    "</script><script>" +
    js +
    "</script><!--" +
    notices.replaceAll("--", "—") +
    "--></body></html>",
);
await build({
  entryPoints: ["src/model.ts"],
  outfile: "dist/model.cjs",
  platform: "node",
  format: "cjs",
});
