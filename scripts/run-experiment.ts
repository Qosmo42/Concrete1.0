import { runExperiment } from "../server/experiment.js";

const result = await runExperiment();
console.log(JSON.stringify(result, null, 2));
