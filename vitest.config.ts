import { readFile } from "node:fs/promises";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const page = await readFile("index.html", "utf8");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: { TEST_MIGRATIONS: await readD1Migrations("./migrations") },
          // The plugin does not serve static assets, so this stands in for the built app.
          serviceBindings: {
            ASSETS: () =>
              new Response(page, {
                headers: { "Content-Type": "text/html", "X-From-Headers-File": "yes", ETag: '"1"' },
              }),
          },
        },
      }),
    ],
    test: { include: ["{test,src}/**/*.test.ts"], setupFiles: ["./test/setup.ts"] },
  };
});
