export async function loadAddon(name: "embeddings" | "mcp") {
  const specifier = "@internet-kid/codeatlas-" + name;
  try {
    import.meta.resolve(specifier);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(
        `Optional package missing. Build ${specifier} from the CodeAtlas v0.5.1 source and install it alongside the CLI. See https://github.com/internet-kid/CodeAtlas#packages-in-051`,
      );
    }
    throw error;
  }
  return import(specifier);
}
