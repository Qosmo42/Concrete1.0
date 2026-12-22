import fs from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite-plus";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { minify as minifyHtml } from "html-minifier-terser";

function minifyHtmlPlugin(): Plugin {
  return {
    name: "minify-html",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return minifyHtml(html, {
          collapseWhitespace: true,
          conservativeCollapse: false,
          removeComments: true,
          removeRedundantAttributes: true,
          removeScriptTypeAttributes: true,
          removeStyleLinkTypeAttributes: true,
          removeAttributeQuotes: true,
          removeEmptyAttributes: true,
          useShortDoctype: true,
          minifyCSS: true,
          minifyJS: { ecma: 5 },
          processConditionalComments: true,
          sortAttributes: true,
          sortClassName: true,
        });
      },
    },
  };
}

function injectInitialDataPlugin(backend: string): Plugin {
  return {
    name: "inject-initial-data",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const [urlPath = "/"] = (req.url ?? "/").split("?");
        if (
          req.method !== "GET" ||
          urlPath.startsWith("/api") ||
          urlPath.startsWith("/@") ||
          urlPath.startsWith("/src") ||
          urlPath.startsWith("/node_modules") ||
          (urlPath.includes(".") && !urlPath.endsWith(".html"))
        ) {
          return next();
        }
        try {
          const goRes = await fetch(`${backend}/`, {
            headers: {
              cookie: req.headers.cookie ?? "",
              "user-agent": req.headers["user-agent"] ?? "",
            },
          });
          if (!goRes.ok) return next();
          const goHtml = await goRes.text();
          const dataMatch = goHtml.match(
            /<script>window\.__INITIAL_DATA__=(.+?);<\/script>/,
          );
          const baseTag = goHtml.match(/<base\s+href="[^"]*"[^>]*>/)?.[0];
          if (!dataMatch) return next();
          const srcHtml = fs.readFileSync(
            path.resolve(import.meta.dirname, "index.html"),
            "utf-8",
          );
          let html = await server.transformIndexHtml(req.url ?? "/", srcHtml);
          if (baseTag) {
            html = html.replace("<head>", `<head>${baseTag}`);
          }
          html = html.replace(
            "</head>",
            `<script>window.__INITIAL_DATA__=${dataMatch[1]};</script></head>`,
          );
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Vary", "Cookie");
          res.end(html);
        } catch {
          next();
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  const backend = env.VITE_BACKEND_URL || "http://127.0.0.1:3005";

  return {
    base: "./",
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    plugins: [
      injectInitialDataPlugin(backend),
      react(),
      tailwindcss(),
      minifyHtmlPlugin(),
    ],
    lint: {
      plugins: ["typescript", "unicorn", "react", "oxc"],
      categories: { correctness: "error" },
      env: { browser: true, node: true },
      ignorePatterns: ["**/node_modules/**", "**/dist/**"],
      options: { typeAware: true, typeCheck: true },
      rules: {
        "typescript/consistent-type-imports": "error",
        "typescript/no-explicit-any": "error",
        "no-unused-vars": "error",
        "react/rules-of-hooks": "error",
        "react/exhaustive-deps": "error",
        "no-debugger": "error",
        "no-empty": ["error", { allowEmptyCatch: true }],
        "no-var": "error",
        "prefer-const": "error",
      },
    },
    fmt: {
      printWidth: 90,
      tabWidth: 2,
      trailingComma: "all",
      endOfLine: "lf",
      sortPackageJson: false,
      ignorePatterns: ["pnpm-lock.yaml", "**/dist", "**/node_modules"],
    },
    build: {
      target: "es2020",
      sourcemap: false,
      rolldownOptions: {
        output: {
          entryFileNames: "assets/[name]-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": {
          target: backend,
          changeOrigin: false,
          secure: false,
          ws: true,
        },
      },
    },
  };
});
