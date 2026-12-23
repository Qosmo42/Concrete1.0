import { defineConfig } from "vite";
import { releases } from "./releases.mjs";
import { documents } from "./documents.mjs";
export default defineConfig(({ command, isSsrBuild }) => {
  const pages = documents();
  return {
    base: "/",
    define: {
      __RELEASES__: JSON.stringify(releases()),
      __PAGES__: JSON.stringify(
        command === "serve" || isSsrBuild
          ? pages
          : Object.fromEntries(
              Object.entries(pages).map(([url, p]) => [
                url,
                { ...p, html: "" },
              ]),
            ),
      ),
    },
    build: {
      rolldownOptions: {
        onwarn(warning, warn) {
          if (
            warning.code === "MODULE_LEVEL_DIRECTIVE" &&
            warning.message.includes("use client")
          )
            return;
          warn(warning);
        },
      },
    },
  };
});
