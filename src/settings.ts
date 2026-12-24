/** Serializable, versioned preferences. All values loaded from disk are validated. */
export type Shape = "portrait" | "square" | "landscape";
export type Background = "spotlight" | "static" | "minimal";
export type Source = "recent" | "favorites" | "installed" | "all" | "steam" | "custom";
export type Sort = "recent" | "alphabetical" | "collection";
export type Accent = "violet" | "blue" | "teal" | "rose" | "emerald" | "amber" | "custom";
export type NotificationPosition =
  | "top-center"
  | "bottom-center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "steam";

export interface CustomCollection {
  id: string;
  name: string;
  appIds: number[];
}

export interface Settings {
  schema: 5;
  enabled: boolean;
  feed: "page" | "hidden";
  reflection: boolean;
  shine: boolean;
  home: boolean;
  gameDetails: boolean;
  launch: boolean;
  hideLaunchController: boolean;
  library: boolean;
  menus: boolean;
  qam: boolean;
  settings: boolean;
  keyboard: boolean;
  notifications: boolean;
  shape: Shape;
  carouselSize: number;
  carouselGap: number;
  centered: boolean;
  focusScale: number;
  background: Background;
  staticAppId: number;
  source: Source;
  steamCollection: string;
  customCollection: string;
  collections: CustomCollection[];
  sort: Sort;
  showFriends: boolean;
  showFriendActivity: boolean;
  showNews: boolean;
  showRecommendations: boolean;
  branding: boolean;
  accent: Accent;
  customAccent: string;
  tint: number;
  opacity: number;
  blur: number;
  radius: number;
  animation: number;
  reducedEffects: boolean;
  cleanDetails: boolean;
  showGameLogo: boolean;
  gameLogoSize: number;
  cinematicLaunch: boolean;
  showLaunchLogo: boolean;
  launchLogoSize: number;
  notificationPosition: NotificationPosition;
  notificationSize: number;
  notificationOpacity: number;
}

export const DEFAULTS: Readonly<Settings> = {
  schema: 5,
  enabled: true,
  feed: "page",
  reflection: true,
  shine: true,
  home: true,
  gameDetails: true,
  launch: true,
  hideLaunchController: true,
  library: true,
  menus: true,
  qam: true,
  settings: true,
  keyboard: true,
  notifications: true,
  shape: "portrait",
  carouselSize: 100,
  carouselGap: 4,
  centered: false,
  focusScale: 104,
  background: "static",
  staticAppId: 0,
  source: "recent",
  steamCollection: "",
  customCollection: "",
  collections: [],
  sort: "recent",
  showFriends: false,
  showFriendActivity: false,
  showNews: false,
  showRecommendations: false,
  branding: true,
  accent: "violet",
  customAccent: "#9c88ff",
  tint: 65,
  opacity: 90,
  blur: 16,
  radius: 22,
  animation: 180,
  reducedEffects: false,
  cleanDetails: true,
  showGameLogo: true,
  gameLogoSize: 100,
  cinematicLaunch: true,
  showLaunchLogo: true,
  launchLogoSize: 100,
  notificationPosition: "top-center",
  notificationSize: 100,
  notificationOpacity: 85,
};

export const ACCENTS: Record<Exclude<Accent, "custom">, string> = {
  violet: "#a18bff",
  blue: "#79afff",
  teal: "#69d8ce",
  rose: "#f2a0c5",
  emerald: "#37d99a",
  amber: "#ffcb8a",
};

const BOOL_KEYS = [
  "enabled",
  "home",
  "reflection",
  "shine",
  "gameDetails",
  "launch",
  "hideLaunchController",
  "library",
  "menus",
  "qam",
  "settings",
  "keyboard",
  "notifications",
  "centered",
  "showFriends",
  "showFriendActivity",
  "showNews",
  "showRecommendations",
  "branding",
  "reducedEffects",
  "cleanDetails",
  "showGameLogo",
  "cinematicLaunch",
  "showLaunchLogo",
] as const;
const NUM_RANGES = {
  carouselSize: [70, 130],
  carouselGap: [4, 28],
  focusScale: [100, 110],
  gameLogoSize: [60, 150],
  launchLogoSize: [60, 150],
  tint: [0, 65],
  opacity: [30, 100],
  blur: [0, 36],
  radius: [0, 28],
  animation: [0, 400],
  notificationSize: [80, 125],
  notificationOpacity: [55, 100],
} as const;
const CHOICES = {
  feed: ["page", "hidden"],
  shape: ["portrait", "square", "landscape"],
  background: ["spotlight", "static", "minimal"],
  source: ["recent", "favorites", "installed", "all", "steam", "custom"],
  sort: ["recent", "alphabetical", "collection"],
  accent: ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"],
  notificationPosition: [
    "top-center",
    "bottom-center",
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
    "steam",
  ],
} as const;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function integer(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function normalizeSettings(value: unknown): Settings {
  const input = record(value);
  const result: Settings = { ...DEFAULTS, collections: [] };
  for (const key of BOOL_KEYS) {
    if (typeof input[key] === "boolean") result[key] = input[key];
  }
  for (const key of Object.keys(NUM_RANGES) as (keyof typeof NUM_RANGES)[]) {
    const candidate = input[key];
    const [min, max] = NUM_RANGES[key];
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      result[key] = Math.round(Math.max(min, Math.min(max, candidate)));
    }
  }
  // Migrate Alpha 8’s unchanged cover-spacing default; keep customized gaps.
  if (input.schema === 4 && input.carouselGap === 12) result.carouselGap = DEFAULTS.carouselGap;
  // Removed inline feed automatically normalizes to Down to open.
  // Alpha 4 used home=false to opt out of its replacement dashboard.
  // Give the native treatment a fresh default once. Respect the master switch.
  if (input.schema === 1 || input.schema === 2) result.home = true;
  // Adopt Steam’s normal launch layout for existing default installations.
  if (
    (input.schema === 1 || input.schema === 2 || input.schema === 3) &&
    input.launch === true &&
    input.cinematicLaunch === true
  ) {
    result.launch = false;
    result.cinematicLaunch = false;
  }
  // Only migrate the complete previous material preset. Keep customized mixes intact.
  if (
    input.schema === 2 &&
    input.feed === undefined &&
    input.tint === 34 &&
    input.opacity === 55 &&
    input.blur === 28 &&
    input.radius === 16
  ) {
    for (const key of ["tint", "opacity", "blur", "radius"] as const) result[key] = DEFAULTS[key];
  }
  // Upgrade untouched Alpha 3 material defaults without discarding other preferences.
  if (input.schema === 1) {
    if (input.opacity === 74) result.opacity = DEFAULTS.opacity;
    if (input.blur === 22) result.blur = DEFAULTS.blur;
  }
  for (const key of Object.keys(CHOICES) as (keyof typeof CHOICES)[]) {
    const candidate = input[key];
    if (typeof candidate === "string" && (CHOICES[key] as readonly string[]).includes(candidate)) {
      Object.assign(result, { [key]: candidate });
    }
  }
  for (const key of ["steamCollection", "customCollection"] as const) {
    if (typeof input[key] === "string") result[key] = input[key].slice(0, 200);
  }
  result.staticAppId = integer(input.staticAppId);
  if (typeof input.customAccent === "string" && /^#[a-fA-F0-9]{6}$/.test(input.customAccent)) {
    result.customAccent = input.customAccent;
  }
  if (Array.isArray(input.collections)) {
    const ids = new Set<string>();
    for (const raw of input.collections.slice(0, 50)) {
      const collection = record(raw);
      if (
        typeof collection.id !== "string" ||
        !/^[\w-]{1,80}$/.test(collection.id) ||
        ids.has(collection.id) ||
        typeof collection.name !== "string" ||
        !collection.name.trim()
      )
        continue;
      ids.add(collection.id);
      result.collections.push({
        id: collection.id,
        name: collection.name.trim().slice(0, 80),
        appIds: Array.isArray(collection.appIds)
          ? [...new Set(collection.appIds.map(integer).filter(Boolean))].slice(0, 1000)
          : [],
      });
    }
  }
  return result;
}

export function accentColor(settings: Settings): string {
  return settings.accent === "custom" ? settings.customAccent : ACCENTS[settings.accent];
}
