import fs from "node:fs";
import path from "node:path";

/**
 * Finds the event's own artwork in public/assets at build time.
 * Drop files in, rebuild, and the matching scenes pick them up. See README.md.
 */
const ROOT = path.join(process.cwd(), "public", "assets");
const IMG = ["webp", "avif", "png", "svg", "jpg", "jpeg"];

function find(name: string, exts = IMG): string | null {
  for (const e of exts) if (fs.existsSync(path.join(ROOT, `${name}.${e}`))) return `/assets/${name}.${e}`;
  return null;
}

export type EventAssets = {
  logo: string | null;
  venueImage: string | null;
  venueVideo: string | null;
  organiserLogo: string | null;
  waveLogo: string | null;
};

export function getAssets(): EventAssets {
  return {
    logo: find("logo"),
    venueImage: find("venue/venue"),
    venueVideo: find("venue/venue", ["mp4", "webm"]),
    organiserLogo: find("organisers/n-entertainment"),
    waveLogo: find("organisers/wave"),
  };
}
