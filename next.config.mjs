/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  devIndicators: false,
  outputFileTracingRoot: import.meta.dirname,
};

export default nextConfig;
