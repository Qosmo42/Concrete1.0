import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const serverClientPath = path.resolve(rootDir, "src/client.js");
const staticClientPath = path.resolve(rootDir, "src/static-client.js");

export default defineConfig(({ mode }) => {
  const isPages = mode === "pages" || process.env.VITE_STATIC === "true";
  return {
    base: isPages ? "./" : "/",
    plugins: isPages
      ? [
          {
            name: "kimo-pages-static",
            enforce: "pre",
            resolveId(source, importer) {
              if (!importer || !source.startsWith(".")) return null;
              const target = path
                .resolve(path.dirname(importer), source)
                .replace(/\.(js|mjs)$/, "")
                .toLowerCase();
              const expected = serverClientPath
                .replace(/\.js$/, "")
                .toLowerCase();
              if (target === expected) return staticClientPath;
              return null;
            },
            transformIndexHtml(html) {
              return html
                .replaceAll('href="/assets/', 'href="./assets/')
                .replaceAll('href="/clips/', 'href="./clips/')
                .replaceAll('src="/assets/', 'src="./assets/')
                .replaceAll('src="/clips/', 'src="./clips/');
            },
            generateBundle(_, bundle) {
              for (const chunk of Object.values(bundle)) {
                if (
                  chunk.type === "asset" &&
                  chunk.fileName.endsWith(".css") &&
                  typeof chunk.source === "string"
                ) {
                  chunk.source = chunk.source.replaceAll(
                    'url("/clips/',
                    'url("../clips/',
                  );
                }
              }
            },
          },
        ]
      : [],
  };
});
