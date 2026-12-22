import { join } from "node:path";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";

const SPEC_DIR = join(import.meta.dirname, "../../docs");
const SPEC_URL = "/docs/openapi.yaml";

// Everything the page loads. `swaggerUi.serve` would also answer with the
// Petstore demo (/index.html), and with the init script for any method and any
// path that ends in its name.
const PAGE_FILES = new Set([
  "/",
  "/favicon-16x16.png",
  "/favicon-32x32.png",
  "/swagger-ui-bundle.js",
  "/swagger-ui-init.js",
  "/swagger-ui-standalone-preset.js",
  "/swagger-ui.css",
]);

export const docsRouter = Router();

docsRouter.get("/openapi.yaml", (_req, res) => {
  // With `root`, a dot folder above the project does not make the file hidden.
  res.sendFile("openapi.yaml", { root: SPEC_DIR });
});

docsRouter.use((req, _res, next) => {
  const isRead = req.method === "GET" || req.method === "HEAD";
  // "router" leaves this router, so the request ends in the app's 404.
  next(isRead && PAGE_FILES.has(req.path) ? undefined : "router");
});

// The assets come from the installed package, so the page works offline.
// `validatorUrl: null` keeps the page from calling the online validator.
docsRouter.use(swaggerUi.serve);
docsRouter.get(
  "/",
  swaggerUi.setup(undefined, {
    swaggerOptions: { url: SPEC_URL, validatorUrl: null },
  }),
);
