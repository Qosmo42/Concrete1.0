// The webpack override shared by `render` (programmatic bundle) and `studio` (remotion.config.ts).
// Pure: no import.meta, because Remotion bundles its config file as CommonJS.
import path from "node:path";

export function makeOverride({ promoDir, kitDir, nodeModules }) {
  return (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        "promo-kit": path.join(kitDir, "src/lib"),
        "@promo": promoDir,
      },
      modules: [...(config.resolve?.modules ?? ["node_modules"]), nodeModules],
    },
    resolveLoader: {
      ...(config.resolveLoader ?? {}),
      modules: [...(config.resolveLoader?.modules ?? ["node_modules"]), nodeModules],
    },
  });
}
