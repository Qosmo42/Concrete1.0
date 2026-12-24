import assert from "node:assert/strict";
import test from "node:test";
import { selectGames, validGames, type Game, type LibrarySnapshot } from "../src/library";
import { normalizeSettings } from "../src/settings";

function game(id: number, name: string, lastPlayed: number): Game {
  return {
    appid: id,
    display_name: name,
    rt_last_time_played: lastPlayed,
    visible_in_game_list: true,
  } as Game;
}
const a = game(101, "Amber", 30),
  b = game(102, "Boreal", 100),
  c = game(103, "Cascade", 50);
const library: LibrarySnapshot = {
  all: [a, b, c],
  recent: [b, c, a],
  favorites: [a, c],
  installed: [b, c],
  steamCollections: [{ id: "co-op", name: "Co-op", games: [c, a] }],
};

test("recent, favorites, installed and all are independently selectable", () => {
  assert.deepEqual(
    selectGames(library, normalizeSettings({ source: "recent" })).map((g) => g.appid),
    [102, 103, 101],
  );
  assert.deepEqual(
    selectGames(library, normalizeSettings({ source: "favorites", sort: "alphabetical" })).map(
      (g) => g.appid,
    ),
    [101, 103],
  );
  assert.deepEqual(
    selectGames(library, normalizeSettings({ source: "installed" })).map((g) => g.appid),
    [102, 103],
  );
  assert.equal(selectGames(library, normalizeSettings({ source: "all" })).length, 3);
});

test("Steam and local collections preserve order and tolerate removed games", () => {
  assert.deepEqual(
    selectGames(
      library,
      normalizeSettings({ source: "steam", steamCollection: "co-op", sort: "collection" }),
    ).map((g) => g.appid),
    [103, 101],
  );
  const custom = normalizeSettings({
    source: "custom",
    customCollection: "c",
    sort: "collection",
    collections: [{ id: "c", name: "Couch", appIds: [103, 999, 101, 103] }],
  });
  assert.deepEqual(
    selectGames(library, custom).map((g) => g.appid),
    [103, 101],
  );
  assert.deepEqual(selectGames(library, normalizeSettings({ source: "custom" })), []);
});

test("invalid or duplicate library records cannot create broken cards", () => {
  assert.equal(
    validGames([a, a, { ...b, visible_in_game_list: false }, { ...c, display_name: "" }]).length,
    1,
  );
});
