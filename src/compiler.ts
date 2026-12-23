import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export function compiler(): typeof import("typescript") {
  return require("typescript");
}
