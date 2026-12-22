// node tests/e2e.mjs http://localhost:3000/nl [map voor schermafbeeldingen]
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import zlib from "node:zlib";
const base = process.argv[2], out = process.argv[3], hash = base.includes("#");
const u = (p) => base + (p ? (hash ? "--" + p.replaceAll("/", "--") : "/" + p) : "");
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [], done = [];
const page = async (vp) => { const c = await b.newContext({ viewport: vp, hasTouch: vp.width < 800, permissions: ["clipboard-read", "clipboard-write"] }); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text())); return p; };
const t = async (n, f) => { try { await f(); done.push("ok   " + n); } catch (e) { done.push("FOUT " + n + ": " + e.message.split("\n").slice(0, 6).join(" | ")); process.exitCode = 1; } };
const shot = async (p, n, o = {}) => out && p.screenshot({ path: `${out}/${n}.jpg`, type: "jpeg", quality: 80, ...o });
const go = async (p, x) => { await p.goto(u(x)); await p.waitForSelector("main h1, main h2, .soon"); };
const crc = (buf) => { let c, r = ~0; for (const x of buf) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
const png = (w, h) => { const ch = (ty, d) => { const l = Buffer.alloc(4), x = Buffer.concat([Buffer.from(ty), d]), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(x)); return Buffer.concat([l, x, c]); }; const i = Buffer.alloc(13); i.writeUInt32BE(w); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 2; const raw = Buffer.alloc((w * 3 + 1) * h, 120); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch("IHDR", i), ch("IDAT", zlib.deflateSync(raw)), ch("IEND", Buffer.alloc(0))]); };

const p = await page({ width: 1280, height: 860 });
await t("winkelwagen toont juiste kleur, foto en gewicht (alle 9 combinaties)", async () => {
  for (const [v, nl] of [["gold", "Goud"], ["red", "Rood"], ["white", "Wit"]]) for (const oz of ["12 OZ", "14 OZ", "16 OZ"]) {
    await go(p, "product/pro-fight-gloves/gold"); await p.locator(".sw", { hasText: nl }).click(); await p.locator(`.pdp-img img[src*="gloves-${v}"]`).waitFor();
    await p.locator(".sz", { hasText: oz }).click(); await p.getByTestId("add").click();
    const l = p.locator("dialog[open] .line").last(); await l.waitFor();
    assert.equal(await l.locator(".line-tx > span").first().textContent(), `${nl}, ${oz}`); assert.match(await l.locator("img").getAttribute("src"), new RegExp(`gloves-${v}`)); assert.equal(await l.locator("strong").textContent(), "Pro Fight Gloves");
    await p.keyboard.press("Escape");
  }
  assert.equal(await p.locator(".count").textContent(), "9");
});
await t("winkelwagen blijft na herladen, aantal en verwijderen werken", async () => {
  await p.reload(); await p.locator(".count", { hasText: "9" }).waitFor(); await p.locator(".tools .icon").nth(1).click(); await shot(p, "cart");
  const d = p.locator("dialog[open]"); await d.locator(".step").nth(1).click(); assert.equal(await p.locator(".count").textContent(), "10");
  for (let i = 0; i < 8; i++) await d.locator(".link").first().click(); assert.equal(await d.locator(".line").count(), 1); await p.keyboard.press("Escape");
});
await t("maat blijft staan als je van kleur wisselt", async () => { await go(p, "product/pro-fight-gloves/gold"); await p.locator(".sz", { hasText: "16" }).click(); await p.locator(".sw", { hasText: "Rood" }).click(); await p.locator('.pdp-img img[src*="red"]').waitFor(); assert(await p.locator(".sz", { hasText: "16" }).locator("input").isChecked()); });
await t("filters, sorteren en lege collectie", async () => {
  await go(p, "apparel"); assert.equal(await p.locator(".grid .card").count(), 5); await p.locator("#f-stock").check(); assert.equal(await p.locator(".grid .card").count(), 4); await p.locator("#f-color").selectOption("Groen"); assert.equal(await p.locator(".grid .card").count(), 1);
  await p.getByRole("button", { name: "Filters wissen" }).click(); await p.locator("#f-sort").selectOption("low"); assert.match(await p.locator(".grid .card").first().textContent(), /WAOAM/); await go(p, "hoodies"); assert(await p.locator(".soon").isVisible());
});
await t("zoeken", async () => { await p.locator(".tools .icon").first().click(); await p.fill("#q", "varsity groen"); assert.equal(await p.locator(".hits li").count(), 1); await p.locator(".hits a").click(); await p.locator('.pdp-img img[src*="varsity-green"]').waitFor(); });
await t("checkout: validatie, mislukte en geslaagde testbetaling", async () => {
  await go(p, "afrekenen"); await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); assert.equal(await p.locator("form .err").count(), 5);
  await p.getByRole("button", { name: "Vul testgegevens in" }).click(); await p.fill("#c-zip", "12"); await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); assert.equal(await p.locator("#e-zip").count(), 1);
  await p.fill("#c-zip", "3011AA"); await shot(p, "checkout"); await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); await p.getByRole("button", { name: "Betaling mislukt" }).click(); await p.locator('p.err[role=alert]').waitFor(); assert.notEqual(await p.locator(".count").textContent(), "0");
  await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); await p.getByRole("button", { name: "Betaling geslaagd" }).click(); await p.locator(".track").waitFor(); assert.equal(await p.locator(".count").count(), 0); assert.equal(await p.getByText("Productiebon bekijken").count(), 0);
});
const price = () => p.getByTestId("price").textContent();
await t("Custom Lab: 3D laadt", async () => { await go(p, "custom-lab"); await p.locator(".st-views").waitFor({ timeout: 60000 }); await p.waitForTimeout(600); await shot(p, "lab-base"); });
await t("klik op het model kiest een onderdeel; kleur verandert het model", async () => {
  const c = await p.locator(".cv canvas").boundingBox(); await p.mouse.click(c.x + c.width * 0.43, c.y + c.height * 0.30); await p.locator("#hex").waitFor(); const name = await p.locator(".parts legend").textContent(); assert.match(name, /Bovenkant|Duim/, name);
  const a = await p.locator(".cv").screenshot(); await p.fill("#hex", "#1fa2ff"); await p.waitForTimeout(500); const z = await p.locator(".cv").screenshot(); assert(!a.equals(z)); assert.match(await p.locator(".prod").textContent(), /Vrije voorbeeldkleur/); await shot(p, "lab-color");
});
await t("kleurenwiel, RGB, favoriet en ongedaan maken", async () => {
  const r = await p.locator(".ring").boundingBox(); await p.mouse.click(r.x + r.width - 8, r.y + r.height / 2); const h = await p.inputValue("#hex"); assert.notEqual(h, "#1fa2ff"); await p.getByRole("button", { name: "Ongedaan maken" }).click(); await p.waitForTimeout(100); assert.equal(await p.inputValue("#hex"), "#1fa2ff"); await p.getByRole("button", { name: "Opnieuw" }).click(); await p.waitForTimeout(100); assert.equal(await p.inputValue("#hex"), h);
  await p.fill("#rgb-R", "10"); assert.match(await p.inputValue("#hex"), /^#0a/); await p.getByRole("button", { name: "Kleur bewaren" }).click(); await p.getByText("Favorieten", { exact: true }).waitFor();
});
await t("tekst, vlag, uploadcontrole", async () => {
  await p.locator("#t-print").click(); const p0 = await price(); await p.getByRole("button", { name: "Tekst", exact: true }).click(); await p.fill("#el-text", "ISMAEL"); await p.getByRole("button", { name: "Vlag", exact: true }).click(); await p.locator("#el-flag").selectOption("sr"); assert.notEqual(await price(), p0);
  await p.setInputFiles("#up", { name: "fake.png", mimeType: "image/png", buffer: Buffer.from("geen png") }); await p.locator("[role=alert]", { hasText: "geen geldige" }).waitFor();
  await p.setInputFiles("#up", { name: "x.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>alert(1)</script></svg>') }); await p.locator("[role=alert]", { hasText: "geweigerd" }).waitFor();
  await p.setInputFiles("#up", { name: "klein.png", mimeType: "image/png", buffer: png(60, 60) }); await p.locator(".els button", { hasText: "klein.png" }).waitFor(); await p.getByTestId("lab-add").click(); await p.locator(".pn .err", { hasText: "te klein" }).waitFor(); await shot(p, "lab-block");
  await p.locator("#t-print").click(); await p.locator(".els button", { hasText: "klein.png" }).click(); await p.getByRole("button", { name: "Verwijder", exact: true }).click();
  await p.setInputFiles("#up", { name: "club.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#f4c414"/><path d="M50 18 80 75H20Z" fill="#101f42"/></svg>') }); await p.locator(".els button", { hasText: "club.svg" }).waitFor();
  await p.locator(".pad").evaluate((x) => x.scrollIntoView({ block: "center", behavior: "instant" })); await p.waitForTimeout(200); const e = await p.locator(".pad-el").boundingBox(); await p.mouse.move(e.x + 20, e.y + 20); await p.mouse.down(); await p.mouse.move(e.x + 20, e.y + 95, { steps: 4 }); await p.mouse.up(); assert(+(await p.inputValue("#el-y")) < -0.2); await p.waitForTimeout(800); await shot(p, "lab-print");
});
await t("opslaan, code delen en weer laden", async () => {
  await p.locator("#t-done").click(); await p.fill("#d-name", "Testontwerp"); await p.waitForTimeout(400); await p.getByRole("button", { name: "Ontwerp opslaan" }).click(); await p.getByText("Opgeslagen in").waitFor(); await p.getByRole("button", { name: /kopiëren/ }).click(); await p.getByText("Gekopieerd").waitFor(); const code = await p.evaluate(() => navigator.clipboard.readText());
  await p.fill("#d-code", "onzin"); await p.getByRole("button", { name: "Code laden" }).click(); await p.getByText("Deze code klopt niet").waitFor(); await p.locator("#t-base").click(); await p.locator(".tpls button").first().click(); await p.locator("#t-done").click(); await p.fill("#d-code", code); await p.getByRole("button", { name: "Code laden" }).click(); await p.locator("#t-done").click(); assert.equal(await p.inputValue("#d-name"), "Testontwerp"); await p.locator(".pn .err", { hasText: "opnieuw" }).waitFor();
  await p.getByRole("button", { name: "Ongedaan maken" }).click(); await p.getByRole("button", { name: "Ongedaan maken" }).click(); await p.waitForTimeout(300); assert.equal(await p.locator(".pn .err").count(), 0); await shot(p, "lab-done");
});
await t("custom bestelling en productiebon", async () => {
  await p.getByTestId("lab-add").click(); await p.locator("dialog[open] .line img[src^=data]").waitFor({ timeout: 30000 }); await p.getByRole("button", { name: "Afrekenen" }).click(); await p.getByRole("button", { name: "Vul testgegevens in" }).click(); await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); await p.getByRole("button", { name: "Betaling geslaagd" }).click(); await p.getByText("Productiebon bekijken").click();
  const x = await p.locator(".bon article").textContent(); for (const s of ["ISMAEL", "SR", "club.svg", "14 OZ", "HEX", "cm", "Ontwerpcode"]) assert(x.includes(s), s); assert.equal(await p.locator(".views img").count(), 3); await shot(p, "bon", { fullPage: true });
});
await t("mijn ontwerpen: 360 graden, dupliceren, verwijderen, openen, bestellen", async () => {
  await p.locator(".nav a", { hasText: "Mijn ontwerpen" }).click(); await p.locator(".vw[data-ready]").waitFor({ timeout: 60000 });
  const a = await p.locator(".vw").screenshot(); await p.waitForTimeout(700); assert(!a.equals(await p.locator(".vw").screenshot()), "model draait niet"); await shot(p, "mine");
  const c = p.locator("article.des"); await c.first().getByRole("button", { name: "Dupliceren" }).click(); assert.equal(await c.count(), 2); assert.equal(await p.locator(".nav .my b").textContent(), "2");
  await c.first().getByRole("button", { name: "Verwijderen" }).click(); assert.equal(await c.count(), 2); await p.getByRole("button", { name: "Annuleren" }).click(); await c.first().getByRole("button", { name: "Verwijderen" }).click(); await p.getByRole("button", { name: "Ja, verwijderen" }).click(); assert.equal(await c.count(), 1);
  await p.locator("#m-oz").selectOption("16"); await p.getByTestId("mine-order").click(); await p.locator("dialog[open] .line", { hasText: "16 OZ" }).waitFor({ timeout: 30000 }); await p.keyboard.press("Escape");
  await c.first().getByRole("button", { name: "Aanpassen" }).click(); await p.locator("#t-done").click(); assert.equal(await p.inputValue("#d-name"), "Testontwerp");
});
for (const [slug, naam, deel, maat] of [["wedstrijdbroekjes", "broekje", "Tailleband", "maat L"], ["trainingspakken", "trainingspak", "Kraag", "jack L, broek M"], ["wedstrijdshirts", "wedstrijdshirt", "Biezen", "maat L"], ["varsity-jackets", "varsity jacket", "Boorden", "maat L"]]) await t(`customize ${slug}: ontwerpen, bewaren, bestellen`, async () => {
  await go(p, "custom-lab/" + slug); await p.locator(".st-views").waitFor({ timeout: 60000 }); assert.match((await p.locator("h1").textContent()).toLowerCase(), new RegExp(naam));
  await p.locator(".sz", { hasText: /^L$/ }).first().click(); await p.locator("#t-colors").click(); await p.locator(".parts label", { hasText: deel }).click(); const x = await p.locator(".cv").screenshot(); await p.locator('.pal button[aria-label="Oranje"]').first().click(); await p.waitForTimeout(900); assert(!x.equals(await p.locator(".cv").screenshot()));
  await p.locator("#t-print").click(); await p.getByRole("button", { name: "Tekst", exact: true }).click(); await p.fill("#el-text", "INGE"); await p.waitForTimeout(900); await shot(p, "lab-" + slug);
  await p.locator("#t-done").click(); await p.fill("#d-name", "Set " + slug); await p.waitForTimeout(400); assert.equal(await p.locator(".pn .err").count(), 0); await p.getByRole("button", { name: "Ontwerp opslaan" }).click(); await p.getByText("Opgeslagen in").waitFor();
  await p.getByTestId("lab-add").click(); await p.locator("dialog[open] .line", { hasText: maat }).last().locator("img[src^=data]").waitFor({ timeout: 30000 }); await p.keyboard.press("Escape");
});
await t("mijn ontwerpen: alle producten, filter en bon met 5 producten", async () => {
  await go(p, "mijn-ontwerpen"); await p.locator(".vw[data-ready]").waitFor({ timeout: 60000 }); await p.locator("article.des").nth(4).waitFor(); await shot(p, "mine-all", { fullPage: true });
  await p.locator(".chips button", { hasText: "Trainingspakken" }).click(); assert.equal(await p.locator("article.des").count(), 1); await p.locator("article.des .card-img").click(); await p.locator(".mst h2", { hasText: "Set trainingspakken" }).waitFor(); await p.locator(".vw[data-ready]").waitFor({ timeout: 60000 }); assert(await p.locator("#m-size2").isVisible());
  await p.reload(); await p.locator("article.des").nth(4).waitFor();
  await go(p, "afrekenen"); await p.getByRole("button", { name: "Vul testgegevens in" }).click(); await p.getByRole("button", { name: "Testbestelling plaatsen" }).click(); await p.getByRole("button", { name: "Betaling geslaagd" }).click(); await p.getByText("Productiebon bekijken").click(); assert.equal(await p.locator(".bon article").count(), 5); const x = await p.locator(".bon").textContent(); for (const w of ["jack L, broek M", "Kleurvlakken", "Drukknopen", "Zoomband", "INGE"]) assert(x.includes(w), w);
});
await t("ontwerpcode opent het juiste product", async () => { await go(p, "custom-lab/wedstrijdbroekjes"); await p.locator("#t-done").click(); await p.getByRole("button", { name: /kopiëren/ }).click(); await p.getByText("Gekopieerd").waitFor(); const c = await p.evaluate(() => navigator.clipboard.readText()); await go(p, "custom-lab"); await p.locator("#t-done").click(); await p.fill("#d-code", c); await p.getByRole("button", { name: "Code laden" }).click(); await p.locator("h1", { hasText: "wedstrijdbroekje" }).waitFor(); await p.locator("#t-done").click(); assert.equal(await p.inputValue("#d-name"), "Set wedstrijdbroekjes"); });
await t("ontwerp uit de vorige versie blijft werken", async () => { const q = await page({ width: 1280, height: 860 }); await go(q, ""); await q.evaluate(() => localStorage.setItem("iibxng.v1", JSON.stringify({ cart: [], orders: [], saved: [{ id: "oud", at: 1, design: { v: 1, name: "Oud", oz: 12, closure: "lace", material: "leather", parts: { top: { hex: "#b80f18", finish: "gloss" } }, els: [], notes: "" } }] }))); await go(q, "mijn-ontwerpen"); await q.reload(); await q.locator(".mst h2", { hasText: "Oud" }).waitFor(); assert.equal(await q.inputValue("#m-oz"), "12"); await q.context().close(); });
await t("hoofdnavigatie: zes categorieën op gelijk niveau", async () => { await go(p, ""); assert.deepEqual((await p.locator(".nav li").allTextContents()).map((x) => x.replace(/\d+$/, "")), ["Home", "Shop", "Limited Editions", "Mijn ontwerpen", "Customize", "Over ons"]); for (const [n, h] of [["Shop", "Shop"], ["Limited Editions", "Limited Editions"], ["Mijn ontwerpen", "Mijn ontwerpen"], ["Customize", "bokshandschoenen"], ["Over ons", "mindset"]]) { await p.locator(".nav a", { hasText: n }).click(); await p.locator("h1", { hasText: h }).waitFor(); assert.equal(await p.locator(".nav [aria-current]").count(), 1); } await go(p, "shop"); assert.equal(await p.locator(".grid .card").count(), 8); });
if (!hash) await t("404 geeft status 404 en een nette pagina", async () => { const r = await p.goto(u("bestaat-niet")); assert.equal(r.status(), 404); await p.locator("h1", { hasText: "404" }).waitFor(); });
await t("taalwissel behoudt de pagina", async () => { await go(p, "bokshandschoenen"); await p.locator(".lang a", { hasText: "EN" }).click(); await p.locator("h1", { hasText: "Boxing Gloves" }).waitFor(); assert.match(p.url(), /boxing-gloves/); });
await t("schone console", async () => assert.deepEqual([...new Set(errs)], []));
await go(p, ""); await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); }); await shot(p, "home", { fullPage: true });
await go(p, "product/pro-fight-gloves/red"); await shot(p, "pdp"); await go(p, "bokshandschoenen"); await shot(p, "col", { fullPage: true });
for (const w of [360, 390, 820]) await t(`geen horizontale overloop op ${w}px`, async () => {
  const m = await page({ width: w, height: 800 }); for (const x of ["", "apparel", "product/the-tracksuit", "custom-lab", "sportscholen", "fight-team", "klantenservice", "over-iibxng", "hoodies", "afrekenen", "shop", "mijn-ontwerpen", "custom-lab/trainingspakken"]) { await go(m, x); const o = await m.evaluate(() => [...document.querySelectorAll("main *,header *,footer *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".st-views,.scroll,.pad,.sr,.ring,.strip,.swap,.chips")).slice(0, 2).map((e) => e.tagName + "." + e.className)); assert.deepEqual(o, [], x + " " + o); }
  if (w < 400) { await go(m, ""); const r = await m.locator(".strip .my a").boundingBox(); assert(r.x >= 0 && r.x + r.width <= w, "Mijn ontwerpen niet direct zichtbaar op " + w); }
  if (w === 390) { await go(m, "mijn-ontwerpen"); await m.locator(".vw[data-ready]").waitFor({ timeout: 60000 }); await shot(m, "m-mine", { fullPage: true }); await go(m, ""); await shot(m, "m-home"); await go(m, "custom-lab"); await m.locator(".st-views").waitFor({ timeout: 60000 }); await m.locator("#t-colors").click(); await m.evaluate(() => document.querySelector(".lab").scrollIntoView()); await m.waitForTimeout(500); await shot(m, "m-lab"); await m.locator(".tools .icon").last().click(); await shot(m, "m-menu"); }
  await m.context().close();
});
console.log(done.join("\n")); await b.close();
