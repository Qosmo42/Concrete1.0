import { readFileSync } from "node:fs";
import deckyPlugin from "@decky/rollup";

const wordmark = {
  name: "frosted-wordmark",
  resolveId(id) {
    if (id === "virtual:ff-wordmark") return "\0ff-wordmark";
  },
  load(id) {
    if (id !== "\0ff-wordmark") return;
    const source = readFileSync(new URL("./assets/Bazzite_Color_Long.svg", import.meta.url));
    this.emitFile({ type: "asset", name: "Bazzite_Color_Long.svg", source });
    return `export default ${JSON.stringify("data:image/svg+xml;base64," + source.toString("base64"))};`;
  },
};

export default deckyPlugin({ plugins: [wordmark] });
