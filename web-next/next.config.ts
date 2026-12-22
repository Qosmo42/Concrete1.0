import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Static export for S3 + CloudFront: `npm run build` emits plain HTML/CSS/JS
// into out/. `trailingSlash` makes every route a directory index.html, and
// images are unoptimized because there is no Next.js image server on S3.
// turbopack.root pins the workspace root to web-next/ so the repo's other
// lockfiles (root, web/) do not get pulled into the module graph.
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
