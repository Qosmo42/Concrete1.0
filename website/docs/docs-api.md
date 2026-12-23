/docs/api/
JavaScript API
Use the CodeAtlas index from Node.js to assemble context for a custom agent.

```js
import { CodeAtlas } from "@internet-kid/codeatlas";

const atlas = CodeAtlas.open({ root: process.cwd() });
const edit = await atlas.edit({ query: "add checkout validation" });
const brief = await atlas.brief({ query: "remove account" });
const results = atlas.search("remove account", "task");
const source = atlas.getContext({
  query: "remove account", mode: "task", depth: 2, maxTokens: 1500
});
const imports = atlas.dependencies("src/index.ts", 3);

// Refresh after editing the project.
atlas.update();
console.log(atlas.updateStats); // files, read, parsed, removed
```

Pass a dedicated `cacheDir` to `CodeAtlas.open` to keep the index outside the project. Give each project a separate cache directory.
