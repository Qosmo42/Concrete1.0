// Base path for deployments under a sub-path (e.g. GitHub Pages project sites).
// Set NEXT_PUBLIC_BASE_PATH at build time; empty for root deployments/local dev.
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const asset = (path: string) =>
  path.startsWith("/") ? `${basePath}${path}` : path;
