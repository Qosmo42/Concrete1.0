/** Routes rebuilt in this redesign. Anything else points at the live site. */
export const LIVE = "https://boyddigitalstudios.com";
const LOCAL = new Set([
  "/",
  "/business",
  "/business-showcase",
  "/projects/disclosure-desk",
  "/projects/the-unknown",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
  "/apps",
  "/games",
]);

/** Resolve a path from the original site to a local route or the live page. */
export function href(path: string): string {
  if (/^https?:/.test(path) || path.startsWith("mailto:")) return path;
  const [p] = path.split(/[?#]/);
  if (p === "" || LOCAL.has(p)) return path;
  return LIVE + path;
}

export function isExternal(path: string) {
  return /^https?:/.test(href(path));
}

export const NAV = [
  { label: "Home", path: "/" },
  { label: "Business", path: "/business" },
  { label: "Live demos", path: "/business-showcase" },
  { label: "Case study", path: "/projects/disclosure-desk" },
  { label: "About", path: "/about" },
];

export const INDUSTRY_LINKS = [
  { label: "Essential · £59/mo", path: "/industries/essential" },
  { label: "Retail", path: "/industries/retail" },
  { label: "Trades", path: "/industries/trades" },
  { label: "Hair & beauty", path: "/industries/salon" },
  { label: "Pet care", path: "/industries/pet" },
  { label: "Food & hospitality", path: "/industries/hospitality" },
  { label: "Luxury brands", path: "/industries/premium" },
  { label: "Professional services", path: "/industries/professional" },
];

export const EMAIL = "boyddigitalstudios@gmail.com";
