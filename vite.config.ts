import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [viteSingleFile()],
  build: { target: "es2022" },
  server: {
    fs: { deny: ["**/.*/**", "**/privacy/**", "**/drafts/**", "**/exports/**", "**/*.key", "**/*.pem", "**/.env*"] },
  },
});
