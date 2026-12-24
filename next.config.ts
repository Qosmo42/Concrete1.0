import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep development-only overlays and generated agent files out of the atlas.
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: { formats: ["image/webp"] },
};

export default config;
