import { json, shelves, person } from "../lunivo";
// Only the server's anonymous, English-language preview can be shared.
export default defineEventHandler(async (event) => {
  const cfg = useRuntimeConfig(event);
  if (cfg.lunivoMode !== "guests" || !cfg.lunivoOrigin)
    throw createError({ statusCode: 404 });
  try {
    const result = shelves.parse(
      await json("/characters/discover-sections/public?limit=12"),
    );
    setResponseHeader(
      event,
      "Cache-Control",
      "public, max-age=60, s-maxage=120",
    );
    return result.sections.map((s) => ({
      key: s.key,
      items: s.characters.filter((c) => c.visibility === 0).map(person),
    }));
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: "Preview unavailable",
    });
  }
});
