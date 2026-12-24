import type { SteamAppOverview } from "@decky/ui/dist/globals/steam-client/App";
import type { Settings } from "./settings";

export type Game = SteamAppOverview & { installed?: boolean };
export interface LibraryCollection {
  id: string;
  name: string;
  games: Game[];
}
export interface LibrarySnapshot {
  all: Game[];
  recent: Game[];
  favorites: Game[];
  installed: Game[];
  steamCollections: LibraryCollection[];
}

function safe<T>(read: () => T, fallback: T): T {
  try {
    return read() ?? fallback;
  } catch {
    return fallback;
  }
}

function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    try {
      if (typeof (value as Iterable<T>)[Symbol.iterator] === "function") {
        return Array.from(value as Iterable<T>);
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function validGames(games: unknown): Game[] {
  return [
    ...new Map(
      asArray<Game>(games)
        .filter(
          (game) =>
            game &&
            Number.isSafeInteger(game.appid) &&
            game.appid > 0 &&
            typeof game.display_name === "string" &&
            game.display_name.trim() &&
            game.visible_in_game_list !== false,
        )
        .map((game) => [game.appid, game]),
    ).values(),
  ];
}

/** Read-only access to Valve's library and collection stores. No Steam data is edited. */
export function readLibrary(): LibrarySnapshot {
  const apps = window.appStore;
  const collections = window.collectionStore;
  function fromCollection(
    collection: () => { visibleApps?: unknown; allApps?: unknown } | undefined,
  ): Game[] {
    const item = safe(collection, undefined);
    if (!item) return [];
    const visible = validGames(safe(() => item.visibleApps, []));
    return visible.length ? visible : validGames(safe(() => item.allApps, []));
  }
  const all = validGames([
    ...fromCollection(() => collections.allGamesCollection),
    ...fromCollection(() => collections.GetCollection("type-games") ?? undefined),
    ...fromCollection(() => collections.allAppsCollection).filter((game) => isShortcut(game)),
  ]);
  // Raw Steam app-store fallback is restricted to playable entries, not DLC or tools.
  const fallback = all.length
    ? all
    : validGames(safe(() => apps.allApps, [])).filter(
        (game) => game.app_type === 1 || game.app_type === 8 || isShortcut(game),
      );
  const recent = fromCollection(() => collections.recentAppsCollection);
  const favorites = fromCollection(() => collections.GetCollection("favorite") ?? undefined);
  const installed = fromCollection(() => collections.localGamesCollection);
  const steamCollections = asArray<(typeof collections.userCollections)[number]>(
    safe(() => collections.userCollections, []),
  )
    .filter(Boolean)
    .map((item) => ({
      id: safe(() => item.id, ""),
      name: safe(() => item.displayName, "Collection"),
      games: fromCollection(() => item),
    }))
    .filter((item) => item.id && item.id !== "favorite");
  return {
    all: fallback,
    recent: recent.length ? recent : fallback.filter((game) => game.rt_last_time_played > 0),
    favorites: favorites.length
      ? favorites
      : fallback.filter((game) => safe(() => collections.BIsFavorite(game), false)),
    installed: installed.length
      ? installed
      : fallback.filter((game) => game.installed || game.local_per_client_data?.installed),
    steamCollections,
  };
}

export function selectGames(snapshot: LibrarySnapshot, settings: Settings): Game[] {
  let games: Game[];
  switch (settings.source) {
    case "all":
      games = snapshot.all;
      break;
    case "installed":
      games = snapshot.installed;
      break;
    case "favorites":
      games = snapshot.favorites;
      break;
    case "steam":
      games = snapshot.steamCollections.find((c) => c.id === settings.steamCollection)?.games ?? [];
      break;
    case "custom": {
      const ids =
        settings.collections.find((c) => c.id === settings.customCollection)?.appIds ?? [];
      const byId = new Map(snapshot.all.map((game) => [game.appid, game]));
      games = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
      break;
    }
    default:
      games = snapshot.recent;
      break;
  }
  games = validGames(games);
  if (settings.sort === "alphabetical")
    return games.sort((a, b) => a.display_name.localeCompare(b.display_name));
  if (settings.sort === "collection") return games;
  return games.sort((a, b) => (b.rt_last_time_played ?? 0) - (a.rt_last_time_played ?? 0));
}

export function isShortcut(game: Game): boolean {
  return game.app_type === 1073741824 || game.appid >= 2147483648;
}

/** Prefer Steam's resolved local/custom art; remote Steam assets are fallbacks only. */
export function artwork(game: Game, type: "hero" | "portrait" | "landscape" | "logo"): string[] {
  const apps = window.appStore;
  const remote = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/";
  const classic = "https://cdn.cloudflare.steamstatic.com/steam/apps/";
  const name = {
    hero: "library_hero.jpg",
    portrait: "library_600x900.jpg",
    landscape: "header.jpg",
    logo: "logo.png",
  }[type];
  const local =
    type === "hero"
      ? safe(() => apps.GetCustomHeroImageURLs(game), [])
      : type === "portrait"
        ? safe(() => apps.GetCustomVerticalCapsuleURLs(game), [])
        : type === "landscape"
          ? safe(() => apps.GetCustomLandcapeImageURLs(game), [])
          : safe(() => apps.GetCustomLogoImageURLs(game), []);
  const known =
    type === "portrait"
      ? [
          safe(() => apps.GetVerticalCapsuleURLForApp(game), ""),
          ...safe(() => apps.GetCachedVerticalCapsuleURL(game), []),
        ]
      : [];
  const fallback = isShortcut(game)
    ? []
    : [remote + game.appid + "/" + name, classic + game.appid + "/" + name];
  const icon = type === "logo" ? [] : [safe(() => apps.GetIconURLForApp(game), "")];
  return [
    ...new Set(
      [...local, ...known, ...fallback, ...icon].filter(
        (url) =>
          typeof url === "string" &&
          /^(https?:|data:image\/|blob:|steam:|file:|\/assets\/)/i.test(url),
      ),
    ),
  ];
}

export function collectionLabel(settings: Settings, library: LibrarySnapshot): string {
  if (settings.source === "steam")
    return (
      library.steamCollections.find((c) => c.id === settings.steamCollection)?.name ??
      "Steam collection"
    );
  if (settings.source === "custom")
    return (
      settings.collections.find((c) => c.id === settings.customCollection)?.name ??
      "Custom collection"
    );
  return {
    recent: "Recently played",
    all: "All games",
    favorites: "Favorites",
    installed: "Installed",
  }[settings.source];
}
