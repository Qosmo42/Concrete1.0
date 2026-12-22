// Exercise the pinned Zensical worker using the same message format as the browser.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const index = JSON.parse(fs.readFileSync("site/search.json", "utf8"));
const dir = "./site/assets/javascripts/workers/";
const workers = fs.readdirSync(dir).filter(file => /^search\..*\.js$/.test(file));
assert.equal(workers.length, 1);
const queries = [
  ["峰值算力", "zh/product/coreintnpu_product/#spec-peak"],
  ["激活", "zh/product/coreintnpu_evaluation/#eval-activation"],
  ["peak throughput", "en/product/coreintnpu_product/#spec-peak"],
  ["activation", "en/product/coreintnpu_evaluation/#eval-activation"],
];
const timeout = setTimeout(() => { throw Error("Search worker timed out"); }, 15000);
global.self = global;
global.postMessage = ({ type, data }) => {
  if (type === 3) {
    const [query, expected] = queries.shift();
    const results = data.items.slice(0, 5).map(item => index.items[item.id].location);
    assert(results.includes(expected), JSON.stringify({query, expected, results}));
    console.log(query, "→", expected, "rank", results.indexOf(expected) + 1);
  } else {
    assert.equal(type, 1, "Worker failed to initialize or search");
  }
  if (!queries.length) return clearTimeout(timeout);
  const filter = { input: {type: "operator", data: {operator: "and", operands: []}} };
  self.onmessage({data: {type: 2, data: {input: queries[0][0], filter}}});
};
require(dir + workers[0]);
self.onmessage({data: {type: 0, data: index}});
