import { rmSync } from "node:fs";
// Remove obsolete compiled modules before packaging after the 0.1 split.
for (const name of ["mcp", "semantic"])
  for (const ext of ["js", "d.ts"])
    rmSync(new URL("../dist/" + name + "." + ext, import.meta.url), {
      force: true,
    });
