import js from "@eslint/js";
import convex from "@convex-dev/eslint-plugin";
import { defineConfig } from "eslint/config";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
  { ignores: ["**/build/**", "**/.svelte-kit/**", "**/_generated/**"] },
  js.configs.recommended,
  ts.configs.recommended,
  svelte.configs.recommended,
  {
    files: ["**/*.svelte"],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { parser: ts.parser },
    },
  },
  // These two pages are exported by standalone Vite, without SvelteKit's $app/paths.
  {
    files: ["apps/web/src/routes/{SongPages,Requests}.svelte"],
    rules: {
      "svelte/no-navigation-without-resolve": ["error", { ignoreLinks: true }],
    },
  },
  ...convex.configs.recommended,
);
