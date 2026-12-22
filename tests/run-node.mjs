// node tests/run-node.mjs
import { runAll } from './logic.test.js';
const { pass, fail } = await runAll(msg => console.log(msg));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
