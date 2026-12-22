import fs from "node:fs/promises";
import path from "node:path";

const base = "https://abbastechnical.ae";
const outDir = path.resolve("public/assets");

const files = {
  "hero-technicians.webp":
    `${base}/wp-content/uploads/2026/06/Abbas-Technical-Services-technician-team-%E2%80%94-AC-specialist-electrician-and-plumber-in-Dubai-uniforms-ready-for-home-maintenance.webp`,
  "home-maintenance.webp":
    `${base}/wp-content/uploads/2026/06/Abbas-Technical-Services-%E2%80%94-home-maintenance-company-Dubai.webp`,
  "logo-header.avif": `${base}/wp-content/uploads/2025/09/Abbas-Techinical-Logo-square-1-1-300x288.avif`,
  "logo-full.avif": `${base}/wp-content/uploads/2025/09/Abbas-Techinical-Logo-square-1-1.avif`,
  "logo-circle.avif": `${base}/wp-content/uploads/2025/10/Abbas-Technical-Circle-Logo-without-Bg-1.avif`,
  "favicon.avif": `${base}/wp-content/uploads/2025/10/Abbas-Technical-Circle-Logo-with-Bg-2-150x150.avif`,
  "flag-en.png": `${base}/wp-content/plugins/wplingua/assets/images/rectangular/_e.png`,
  "flag-ar.png": `${base}/wp-content/plugins/wplingua/assets/images/circle/_a.png`,
  "service-ac.webp": `${base}/wp-content/uploads/2026/04/AC-Installation.webp`,
  "service-electrical.webp": `${base}/wp-content/uploads/2026/04/Main-Distribution-Board-MDB-Installation.webp`,
  "service-plumbing.webp": `${base}/wp-content/uploads/2026/04/Professional-Plumbing-Services-1.webp`,
  "service-ceiling.webp": `${base}/wp-content/uploads/2026/04/Gypsum-Board-Ceiling-Installation.webp`,
  "service-renovation.webp": `${base}/wp-content/uploads/2026/04/Wallpaper-for-Office-Restaurant-and-Retail-Interior.webp`,
  "service-tiles.webp": `${base}/wp-content/uploads/2026/04/Marble-Granite-and-Porcelain-Tile-Fixing.webp`,
  "service-carpentry.webp": `${base}/wp-content/uploads/2026/04/Custom-Furniture-Design-and-Manufacturing.webp`,
  "service-metal.webp": `${base}/wp-content/uploads/2026/04/Gate-and-Grill-Fabrication.webp`,
  "service-irrigation.webp": `${base}/wp-content/uploads/2026/04/Professional-Irrigation-Dubai.webp`,
  "service-demolition.webp": `${base}/wp-content/uploads/2026/09/demolition-work-dubai.webp`,
  "service-painting.webp": `${base}/wp-content/uploads/2026/10/Sunlit-Living-Room-Repaint-in-Progress.webp`,
  "blog-ev.webp": `${base}/wp-content/uploads/2026/09/home-ev-charger-installation-dubai-hero-768x432.webp`,
  "blog-water.webp": `${base}/wp-content/uploads/2026/09/dubai-municipality-water-tank-cleaning-768x512.webp`,
  "blog-pressure.webp": `${base}/wp-content/uploads/2026/08/low-water-pressure-dubai-hero-768x432.webp`,
};

await fs.mkdir(outDir, { recursive: true });

for (const [name, url] of Object.entries(files)) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} for ${name}: ${url}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(path.join(outDir, name), buffer);
  console.log(`${name}: ${buffer.length} bytes`);
}
