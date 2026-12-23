import { readFileSync, readdirSync } from "node:fs";
import { marked } from "marked";
export function documents() {
  const pages = {};
  for (const file of readdirSync(new URL("./docs/", import.meta.url)).filter(
    (f) => f.endsWith(".md"),
  )) {
    const [route, title, description, ...body] = readFileSync(
      new URL("./docs/" + file, import.meta.url),
      "utf8",
    ).split("\n");
    if (!route.startsWith("/") || !route.endsWith("/") || pages[route])
      throw Error(file);
    pages[route] = {
      title,
      description,
      html: marked.parse(
        body
          .join("\n")
          .replace(
            "<!-- license -->",
            () =>
              "~~~text\n" +
              readFileSync(new URL("../LICENSE", import.meta.url), "utf8") +
              "\n~~~",
          ),
      ),
    };
  }
  return pages;
}
