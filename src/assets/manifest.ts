import rawManifest from "../../assets/manifest.json";

export type AssetCategory =
  | "race"
  | "class"
  | "boss"
  | "enemy"
  | "companion"
  | "biome"
  | "hazard"
  | "poi"
  | "ui"
  | "dice";

export interface AnimationSpec {
  row: number;
  frames: number;
  fps: number;
  loop: boolean;
}

export interface PlaceholderSpec {
  glyph: string;
  bg: string;
  border: string;
  fg: string;
  shape: string;
}

export interface AssetEntry {
  id: string;
  category: AssetCategory;
  label: string;
  path: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  animations: Record<string, AnimationSpec>;
  placeholder: PlaceholderSpec;
}

export interface AssetManifest {
  version: string;
  tileSize: number;
  entries: AssetEntry[];
}

export const ASSET_MANIFEST: AssetManifest = rawManifest as unknown as AssetManifest;

const assetIndex = new Map<string, AssetEntry>(
  ASSET_MANIFEST.entries.map((entry) => [entry.id, entry])
);

const loadedImages = new Map<string, HTMLImageElement | null>();

export function getAsset(id: string): AssetEntry | undefined {
  return assetIndex.get(id);
}

export function getAssetsByCategory(category: AssetCategory): AssetEntry[] {
  return ASSET_MANIFEST.entries.filter((entry) => entry.category === category);
}

export function probeSpriteSheet(entry: AssetEntry): Promise<HTMLImageElement | null> {
  if (loadedImages.has(entry.id)) {
    return Promise.resolve(loadedImages.get(entry.id) ?? null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      loadedImages.set(entry.id, img);
      resolve(img);
    };
    img.onerror = () => {
      loadedImages.set(entry.id, null);
      resolve(null);
    };
    img.src = `/${entry.path}`;
  });
}

export function renderPlaceholderSvg(entry: AssetEntry, size = 40): string {
  const { bg, border, fg, glyph, shape } = entry.placeholder;
  const shapeMarkup =
    shape === "circle"
      ? `<circle cx="20" cy="20" r="16" fill="${bg}" stroke="${border}" stroke-width="2.5" />`
      : shape === "diamond"
        ? `<polygon points="20,3 37,20 20,37 3,20" fill="${bg}" stroke="${border}" stroke-width="2.5" />`
        : shape === "hex"
          ? `<polygon points="11,4 29,4 37,20 29,36 11,36 3,20" fill="${bg}" stroke="${border}" stroke-width="2.5" />`
          : shape === "shield"
            ? `<path d="M6,5 H34 V20 C34,29 20,36 20,36 C20,36 6,29 6,20 Z" fill="${bg}" stroke="${border}" stroke-width="2.5" />`
            : shape === "crown"
              ? `<polygon points="4,33 4,12 13,20 20,6 27,20 36,12 36,33" fill="${bg}" stroke="${border}" stroke-width="2.5" />`
              : shape === "star"
                ? `<polygon points="20,3 25,14 37,15 28,23 31,36 20,29 9,36 12,23 3,15 15,14" fill="${bg}" stroke="${border}" stroke-width="2.2" />`
                : `<rect x="4" y="4" width="32" height="32" rx="${shape === "rounded" ? 6 : 2}" fill="${bg}" stroke="${border}" stroke-width="2.5" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" class="pixelated shrink-0" role="img" aria-label="${entry.label}">${shapeMarkup}<text x="20" y="24" text-anchor="middle" fill="${fg}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="700" font-size="${glyph.length > 2 ? 9 : 11}">${glyph}</text></svg>`;
}
