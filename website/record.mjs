import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { writeFileSync, readFileSync } from "node:fs";
import { getEncoding } from "js-tiktoken";
const root = fileURLToPath(new URL("example", import.meta.url));
const run = (...args) =>
  execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("../dist/cli.js", import.meta.url)),
      "--root",
      root,
      ...args,
    ],
    { encoding: "utf8" },
  ).trimEnd();
const encoding = getEncoding("cl100k_base");
const data = [
  ["Session refresh", "Fix session token refresh", "Account.tsx"],
  ["Cart quantity", "Increase cart quantity limit", "Cart.tsx"],
  ["Checkout", "Validate email at checkout", "Checkout.tsx"],
].map(([label, query, file]) => {
  const dependencies = JSON.parse(run("dependencies", file));
  const files = [file, ...dependencies.map((d) => d.file)];
  const context = run("edit", query, "--tokens", "600");
  return {
    label,
    query,
    files,
    dependencies,
    context,
    tokens: encoding.encode(context).length,
    source: files
      .map(
        (name) => "// " + name + "\n" + readFileSync(root + "/" + name, "utf8"),
      )
      .join("\n"),
  };
});
writeFileSync(
  new URL("src/examples.json", import.meta.url),
  JSON.stringify(data, null, 2) + "\n",
);
