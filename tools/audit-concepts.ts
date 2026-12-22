import { writeFile } from "node:fs/promises";
import { conceptReport } from "../src/domain/concepts/report";

const path = "docs/机制工坊-基础概念审查.md";
await writeFile(path, conceptReport());
console.log("已更新", path);
