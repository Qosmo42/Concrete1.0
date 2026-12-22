// Used only by `promo-kit studio` (the CLI passes --config here and the paths in env vars).
// Applies the same webpack override as `render`.
import { Config } from "@remotion/cli/config";
// @ts-expect-error plain JS module
import { makeOverride } from "./cli/override.mjs";

const promoDir = process.env.PROMO_KIT_PROMO_DIR;
if (promoDir) {
  Config.overrideWebpackConfig(
    makeOverride({ promoDir, kitDir: process.env.PROMO_KIT_KIT_DIR, nodeModules: process.env.PROMO_KIT_NODE_MODULES }),
  );
}
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
