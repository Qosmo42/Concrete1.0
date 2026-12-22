/*
  Tests for the plain helper functions (no database or API key needed).
  Run with:  npm test
*/
const assert = require("assert");
const v = require("../lib/validate");
const p = require("../lib/prompt");
const recipes = require("../data/recipes");

// ----- validate.js -----
assert.strictEqual(v.isId("v-abc123-xyz9876"), true);
assert.strictEqual(v.isId("short"), false);
assert.strictEqual(v.isId("bad id with spaces"), false);
assert.strictEqual(v.isSlug("tomato-pasta"), true);
assert.strictEqual(v.isSlug("../etc/passwd"), false);

assert.strictEqual(v.cleanIngredient("  Egg "), "Egg");
assert.strictEqual(v.cleanIngredient("12!"), "");
assert.deepStrictEqual(v.cleanIngredients(["egg", "Egg", "rice", "$$", 5]), ["egg", "rice"]);
assert.deepStrictEqual(v.cleanIngredients("not an array"), []);

assert.strictEqual(v.cleanMinutes("20"), 20);
assert.strictEqual(v.cleanMinutes("all"), null);
assert.strictEqual(v.cleanMinutes("9999"), null);
assert.strictEqual(v.cleanQuestion("  no oven\n please  "), "no oven  please");
assert.strictEqual(v.cleanQuestion("x".repeat(500)).length, 200);

assert.strictEqual(v.checkMessage({ name: "Ali", email: "ali@example.com", text: "Hello there" }).errors.length, 0);
assert.strictEqual(v.checkMessage({ name: "A", email: "nope", text: "hi" }).errors.length, 3);

// ----- prompt.js -----
const system = p.buildSystemPrompt(recipes);
assert.ok(system.includes("tomato-pasta"));
assert.ok(system.includes("Only recommend recipes from the list"));

assert.strictEqual(p.buildUserText(["egg", "rice"], 20, ""), "I have: egg, rice. I have 20 minutes at most.");
assert.strictEqual(p.buildUserText(["egg"], null, "no oven"), "I have: egg. no oven");

const contents = p.historyToContents([{ userText: "u1", modelText: "m1" }]);
assert.deepStrictEqual(contents, [
  { role: "user", parts: [{ text: "u1" }] },
  { role: "model", parts: [{ text: "m1" }] }
]);

const good = p.parseReply('{"message":"Try this","picks":[{"id":"tomato-pasta","reason":"You have tomato"},{"id":"made-up","reason":"x"}]}', recipes);
assert.strictEqual(good.message, "Try this");
assert.deepStrictEqual(good.picks, [{ slug: "tomato-pasta", reason: "You have tomato" }]); // unknown id dropped

const fenced = p.parseReply('```json\n{"message":"Hi","picks":[]}\n```', recipes);
assert.strictEqual(fenced.message, "Hi");

const broken = p.parseReply("this is not json", recipes);
assert.strictEqual(broken.message, "this is not json");
assert.deepStrictEqual(broken.picks, []);

console.log("All tests passed");
