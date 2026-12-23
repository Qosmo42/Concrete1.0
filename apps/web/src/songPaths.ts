export function slug(label: string) {
  const value = label
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!value) throw Error("Missing URL slug");
  return value;
}

// The exporter and the player must agree on the exact set of valid links.
export function songPages<
  S extends { title: string; variants: { id: string }[] },
  V extends { name: string },
>(tracks: S[], voices: V[]) {
  type Page = { song: S; version?: S["variants"][number]; voice?: V };
  const pages = new Map<string, Page>();
  function add(path: string, page: Page) {
    if (pages.has(path)) throw Error("Duplicate song path: " + path);
    pages.set(path, page);
  }
  for (const song of tracks) {
    const path = "/songs/" + slug(song.title);
    add(path, { song });
    for (const version of song.variants) {
      const style = path + "/" + slug(version.id);
      add(style, { song, version });
      for (const voice of voices)
        add(style + "/" + slug(voice.name), { song, version, voice });
    }
  }
  return pages;
}
