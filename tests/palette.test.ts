import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { DEFAULTS } from "../src/settings";
import { NativePalette, retintColor } from "../src/theme/palette";

test("palette retints native blue and keeps semantic status colors", () => {
  assert.notEqual(retintColor("#1a9fff", DEFAULTS), "#1a9fff");
  assert.equal(retintColor("#29c66a", DEFAULTS), "#29c66a");
  assert.equal(retintColor("#c82233", DEFAULTS), "#c82233");
  assert.equal(retintColor("#ffffff", DEFAULTS), "#ffffff");
  assert.match(retintColor("rgba(20,30,45,0.5)", DEFAULTS), /, 0.5\)$/);
});

test("native CSSOM palette is reversible and leaves own styles alone", () => {
  const dom = new JSDOM(
    '<style>.fWRX0yh9hj0- {background:#1b2838; color:#1a9fff}</style><style id="frosted-fluorite-styles">.ff-home {background:#1b2838}</style>',
  );
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("#frosted-fluorite-styles")!;
  const rule = doc.styleSheets[0]!.cssRules[0] as CSSStyleRule;
  const original = rule.style.getPropertyValue("background");
  const ownOriginal = (own.sheet!.cssRules[0] as CSSStyleRule).style.getPropertyValue("background");
  const palette = new NativePalette();
  assert.equal(palette.sync(doc, DEFAULTS, own), 2);
  assert.notEqual(rule.style.getPropertyValue("background"), original);
  assert.equal(palette.sync(doc, DEFAULTS, own), 2);
  rule.style.setProperty("color", "red");
  palette.restore(doc);
  assert.match(rule.style.getPropertyValue("background"), /^(?:#1b2838|rgb\(27, 40, 56\))$/);
  assert.equal(rule.style.getPropertyValue("color"), "red");
  assert.equal(
    (own.sheet!.cssRules[0] as CSSStyleRule).style.getPropertyValue("background"),
    ownOriginal,
  );
  dom.window.close();
});
test("neutral dark fills use the theme while grayscale text and black scrims remain intact", () => {
  assert.notEqual(retintColor("#303030", DEFAULTS, true), "#303030");
  assert.equal(retintColor("#303030", DEFAULTS), "#303030");
  assert.equal(retintColor("#0008", DEFAULTS, true), "#0008");
});

test("same repeated literal is retinted separately for fill and text and reverses on unload", () => {
  const dom = new JSDOM(
    '<style>.abcdefghijk- {background:#303030; color:#303030}.lmnopqrstuv- {background:#303030; color:#303030}</style><style id="frosted-fluorite-styles"></style>',
  );
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("#frosted-fluorite-styles")!;
  const rules = [...doc.styleSheets[0]!.cssRules] as CSSStyleRule[];
  const original = rules[0]!.style.getPropertyValue("background");
  const originalText = rules[0]!.style.getPropertyValue("color");
  const palette = new NativePalette();
  assert.equal(palette.sync(doc, DEFAULTS, own), 2);
  for (const rule of rules) {
    assert.equal(rule.style.getPropertyValue("background"), retintColor(original, DEFAULTS, true));
    assert.equal(rule.style.getPropertyValue("color"), originalText);
  }
  const other = { ...DEFAULTS, accent: "emerald" as const };
  assert.equal(palette.sync(doc, other, own), 2);
  for (const rule of rules)
    assert.equal(rule.style.getPropertyValue("background"), retintColor(original, other, true));
  palette.restore(doc);
  for (const rule of rules) assert.equal(rule.style.getPropertyValue("background"), original);
  dom.window.close();
});

test("repeated native stylesheet replacement cannot accumulate retained palette edits", () => {
  const dom = new JSDOM('<style id="frosted-fluorite-styles"></style>');
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("style")!;
  const palette = new NativePalette();
  const makeSheet = () => {
    const style = doc.createElement("style");
    style.textContent = ".abcdefghijk- {background:#1b2838;color:#1a9fff}";
    doc.head.append(style);
    return style;
  };
  const baseline = makeSheet();
  const baselineOriginal = (baseline.sheet!.cssRules[0] as CSSStyleRule).style.getPropertyValue(
    "background",
  );
  assert.equal(palette.sync(doc, DEFAULTS, own), 2);
  for (let i = 0; i < 250; i++) {
    const temporary = makeSheet();
    const rule = temporary.sheet!.cssRules[0] as CSSStyleRule;
    const original = rule.style.getPropertyValue("background");
    assert.equal(palette.sync(doc, DEFAULTS, own), 4);
    assert.notEqual(rule.style.getPropertyValue("background"), original);
    // A concurrent color update must survive even if the sheet is detached.
    rule.style.setProperty("color", "red");
    temporary.remove();
    assert.equal(palette.sync(doc, DEFAULTS, own), 2);
    assert.equal(rule.style.getPropertyValue("background"), original);
    assert.equal(rule.style.getPropertyValue("color"), "red");
    assert.deepEqual(palette.report(doc), { editedSheets: 1, edits: 2, releasedSheets: i + 1 });
  }
  palette.restore(doc);
  assert.deepEqual(palette.report(doc), { editedSheets: 0, edits: 0, releasedSheets: 0 });
  assert.equal(
    (baseline.sheet!.cssRules[0] as CSSStyleRule).style.getPropertyValue("background"),
    baselineOriginal,
  );
  dom.window.close();
});

test("the same CSSStyleSheet can be detached, restored, and retinted if reattached", () => {
  const dom = new JSDOM(
    '<style>.abcdefghijk- {background:#1b2838}</style><style id="frosted-fluorite-styles"></style>',
  );
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("#frosted-fluorite-styles")!;
  const native = doc.styleSheets[0]!;
  const rule = native.cssRules[0] as CSSStyleRule;
  const original = rule.style.getPropertyValue("background");
  // Model a browser retaining the same CSSOM sheet instance through reattachment.
  let sheets = [native, own.sheet!];
  Object.defineProperty(doc, "styleSheets", { get: () => sheets });
  const palette = new NativePalette();
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  const themed = rule.style.getPropertyValue("background");
  sheets = [own.sheet!];
  assert.equal(palette.sync(doc, DEFAULTS, own), 0);
  assert.equal(rule.style.getPropertyValue("background"), original);
  sheets = [native, own.sheet!];
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  assert.equal(rule.style.getPropertyValue("background"), themed);
  palette.restore(doc);
  assert.equal(rule.style.getPropertyValue("background"), original);
  dom.window.close();
});

test("same-count native sheet replacement is detected and restores obsolete edits", () => {
  const dom = new JSDOM(
    '<style>.abcdefghijk- {background:#1b2838}</style><style id="own"></style>',
  );
  const doc = dom.window.document;
  const native = doc.querySelector<HTMLStyleElement>("style")!;
  const own = doc.querySelector<HTMLStyleElement>("#own")!;
  const orig = native.sheet!.cssRules[0] as CSSStyleRule;
  const before = orig.style.getPropertyValue("background");
  const palette = new NativePalette();
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  const replacement = doc.createElement("style");
  replacement.textContent = ".lmnopqrstuv- {color:#1a9fff}";
  native.replaceWith(replacement);
  assert.equal(doc.styleSheets.length, 2);
  const rule = replacement.sheet!.cssRules[0] as CSSStyleRule;
  const unthemed = rule.style.getPropertyValue("color");
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  assert.equal(orig.style.getPropertyValue("background"), before);
  assert.notEqual(rule.style.getPropertyValue("color"), unthemed);
  assert.equal(palette.report(doc).releasedSheets, 1);
  palette.restore(doc);
  assert.equal(rule.style.getPropertyValue("color"), unthemed);
  dom.window.close();
});

test("unrecognized inline sheet is retried when it gains a native signature without replacement", () => {
  const dom = new JSDOM('<style>.ordinary {color:#1a9fff}</style><style id="own"></style>');
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("#own")!;
  const sheet = doc.styleSheets[0]!;
  const rule = sheet.cssRules[0] as CSSStyleRule;
  const palette = new NativePalette();
  const before = rule.style.getPropertyValue("color");
  assert.equal(palette.sync(doc, DEFAULTS, own), 0);
  assert.equal(palette.sync(doc, DEFAULTS, own), 0);
  sheet.deleteRule(0);
  sheet.insertRule(".abcdefghijk- {color:#1a9fff}", 0);
  assert.equal(doc.styleSheets[0], sheet);
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  const after = sheet.cssRules[0] as CSSStyleRule;
  assert.notEqual(after.style.getPropertyValue("color"), before);
  palette.restore(doc);
  assert.equal(after.style.getPropertyValue("color"), before);
  dom.window.close();
});

test("unrecognized inline sheet is not serialized again until its rules change", () => {
  let reads = 0;
  const makeRule = () => ({
    get cssText() {
      reads++;
      return ".plain{color:red}";
    },
  });
  const rules = [makeRule(), makeRule()];
  const sheet = { href: null, ownerNode: { id: "" }, cssRules: rules };
  const doc = { styleSheets: [sheet] } as unknown as Document;
  const own = {} as HTMLStyleElement;
  const palette = new NativePalette();
  palette.sync(doc, DEFAULTS, own);
  palette.sync(doc, DEFAULTS, own);
  assert.equal(reads, 2);
  rules.push(makeRule());
  palette.sync(doc, DEFAULTS, own);
  assert.equal(reads, 5);
});

test("rejected rule identities are periodically revalidated for in-place edits", () => {
  const dom = new JSDOM('<style>.ordinary {color:#1a9fff}</style><style id="own"></style>');
  const doc = dom.window.document;
  const own = doc.querySelector<HTMLStyleElement>("#own")!;
  const rule = doc.styleSheets[0]!.cssRules[0] as CSSStyleRule;
  const before = rule.style.getPropertyValue("color");
  let now = 0;
  const palette = new NativePalette(() => now);
  assert.equal(palette.sync(doc, DEFAULTS, own), 0);
  rule.selectorText = ".abcdefghijk-";
  assert.equal(palette.sync(doc, DEFAULTS, own), 0);
  now = 60_000;
  assert.equal(palette.sync(doc, DEFAULTS, own), 1);
  assert.notEqual(rule.style.getPropertyValue("color"), before);
  palette.restore(doc);
  assert.equal(rule.style.getPropertyValue("color"), before);
  dom.window.close();
});
