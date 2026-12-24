import path from "node:path";

if (process.platform === "win32") {
  process.env.NEXT_TEST_WASM_DIR =
    process.env.NEXT_TEST_WASM_DIR ||
    path.join(process.cwd(), "node_modules", "@next", "swc-wasm-nodejs");
}

const nextConfig = {};

export default nextConfig;
