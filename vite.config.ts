import tailwindcss from "@tailwindcss/vite";
import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const ROOT_DIR = fileURLToPath(new URL(".", import.meta.url));

const IMAGE_MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

function eunioaAssetsPlugin(): Plugin {
  const assetsDir = resolve(ROOT_DIR, "assets");
  return {
    name: "eunioa-assets",
    configureServer(server) {
      server.middlewares.use("/assets", (req, res, next) => {
        const cleanUrl = (req.url ?? "/").split("?")[0];
        const filePath = resolve(assetsDir, `.${cleanUrl}`);
        const mime = IMAGE_MIME_TYPES[extname(filePath)];
        if (mime && filePath.startsWith(assetsDir) && existsSync(filePath) && statSync(filePath).isFile()) {
          res.setHeader("Content-Type", mime);
          createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    },
    closeBundle() {
      const distAssetsDir = resolve(ROOT_DIR, "dist", "assets");
      cpSync(assetsDir, distAssetsDir, { recursive: true });
    }
  };
}

export default defineConfig({
  plugins: [tailwindcss(), eunioaAssetsPlugin()],
  build: {
    assetsDir: "_app"
  }
});
