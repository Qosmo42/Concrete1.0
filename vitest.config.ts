import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],

  test: {
    environment: "node",

    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/**/*.test.ts",
    ],

    exclude: [
      "node_modules",
      ".next",
      "tests/e2e/**",
    ],

    clearMocks: true,
    restoreMocks: true,

    testTimeout: 15000,
    hookTimeout: 30000,

    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "./coverage",

      include: [
        "src/lib/**/*.ts",
        "src/actions/**/*.ts",
      ],

      exclude: [
        "src/generated/**",
        "**/*.test.ts",
      ],
    },
  },
});