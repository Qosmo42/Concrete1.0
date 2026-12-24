import type { NextConfig } from "next";

const isStaticExport = process.env.NEXT_PUBLIC_STATIC === "1";
const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1]?.trim() || "nihon";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
};

if (isStaticExport) {
  nextConfig.output = "export";
  nextConfig.trailingSlash = true;
  nextConfig.basePath = `/${repositoryName}`;
}

export default nextConfig;

