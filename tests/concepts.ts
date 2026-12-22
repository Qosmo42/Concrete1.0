import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Locator } from "playwright";
import { check, parseProject } from "../src/domain/checks";
import { elements, projectStructure } from "../src/domain/concepts/resolve";
import { indexProject, type Project } from "../src/domain/model";
import { makeAtom, setExpression } from "../src/domain/parameters";
import { renderClause } from "../src/domain/render";
import { renderScope } from "../src/domain/scopes";
import { newClause } from "../src/domain/templates";

const dir = process.env.MMW_DEBUG || join(tmpdir(), "mmw-concepts");
await mkdir(dir, { recursive: true });
const channel = process.env.MMW_CHANNEL || "chrome";
const browser = await chromium.launch({ channel, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "zh-CN", reducedMotion: "reduce" });
page.setDefaultTimeout(6000);
await page.context().setOffline(true);
const errors: string[] = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text().slice(0, 200)); });
page.on("request", r => { if (/^https?:/.test(r.url())) errors.push("非离线请求"); });
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const click = (name: string | RegExp) => button(name).click();
const input = (name: string) => page.getByLabel(name, { exact: true });
const choose = (name: string, value: string) => input(name).selectOption(value);
const fill = (name: string, text: string) => input(name).fill(text);
const dialog = page.locator("dialog[open]").last();
const shot = (name: string) => page.screenshot({ path: join(dir, channel + "-concepts-" + name + ".png") });
const body = page.locator(".clause-body");
const undo = () => click("撤销 (Ctrl+Z)");
const group = (p: Project) => p.phases[0].mechanics[0];

async function download(target?: Locator) {
  const wait = page.waitForEvent("download");
  if (target) await target.click();
  else await page.keyboard.press("Control+s");
  const file = await wait;
  const data = await readFile(await file.path());
  await file.delete();
  return data;
}
async function project() {
  return parseProject(JSON.parse((await download()).toString()));
}
async function reload(p: Project) {
  await click("工程与示例");
  await input("打开工程文件").setInputFiles({
    name: "样本.mmw.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(p)),
  });
  await dialog.waitFor({ state: "hidden" });
  await body.first().waitFor();
  assert.deepEqual(await project(), p);
}

async function lookup(word: string, target: string) {
  await click("基础组成");
  await click("词条与操作");
  await fill("查找词条或操作", word);
  const summary = dialog.locator("summary").first();
  assert.equal(await summary.locator("strong").innerText(), word);
  await summary.click();
  await click(target);
}
async function verify() {
  const p = await project();
  const index = indexProject(p);
  assert.deepEqual(await body.allInnerTexts(), group(p).clauses.map(c => renderClause(c, index)));
  assert.deepEqual(check(p).filter(i => i.level === "阻塞"), []);
  await click("导出");
  const data = JSON.parse((await download(button(/^基础组成 · JSON/))).toString());
  assert.deepEqual(data, JSON.parse(JSON.stringify(projectStructure(p))));
  await page.keyboard.press("Escape");
  return p;
}

async function selection() {
  await click("工程与示例");
  await click("新建工程");
  await fill("副本全名", "取样与组合演练");
  await fill("副本简称", "演练");
  await fill("副本 ID", "study");
  await fill("首个机制", "测试塔");
  await click("开始编写");
  await click("添加条款");
  await click("按位置选人");
  await click("插入 1 条");
  const initial = await project();
  await lookup("塔内玩家", "替换候选集合");
  assert.equal(group(await project()).clauses[0].parameters!.pool.items[0].op, "inArea");
  await undo();
  assert.deepEqual(await project(), initial);
  await lookup("本轮未被选中的玩家", "替换候选集合");
  await choose("候选集合 · 发生范围", "上一轮");
  await click("拆开调整 · 选取方式");
  await choose("选取方式 · 取法", "随机选出");
  await choose("选取方式 · 行动", "随机锁定");
  await lookup("外", "替换选取规则与数量 · 位置");
  assert.match(await body.innerText(), /上一轮未被选中的玩家中随机锁定位于西侧塔外的玩家/);
  await undo();
  assert.match(await body.innerText(), /随机锁定位于西侧塔内的玩家/);
  const changed = await verify();
  assert.deepEqual(changed.entities, initial.entities);
  const structure = projectStructure(changed).phases[0].mechanics[0];
  assert.deepEqual(new Set([...elements(structure.clauses[0].steps)].flatMap(n => n.entity ?? [])),
    new Set(initial.entities!.map(e => e.id)));
  await click("基础组成");
  await page.setViewportSize({ width: 390, height: 812 });
  await shot("small");
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1));
  await click(/编辑.*target-0-area-place$/);
  await page.waitForFunction(() => document.activeElement?.id === "field-target-0-area-place");
  await page.setViewportSize({ width: 1440, height: 900 });
  await reload(changed);
  console.log("通过 · 选取方式分项调整、内层词条替换与撤销、三 ID、窄屏定位、结构导出及工程重开");
}

async function scope() {
  const p = await project();
  const ref = (name: string) => "entity:" + p.entities!.find(e => e.name === name)!.id;
  await page.locator("button[title=编辑机制信息]").click();
  await choose("添加适用条件", "quota");
  await choose("适用条件 1 · 人数分支", "多人");
  const count = await dialog.locator(".scope-result").innerText();
  await click("展开人数 · 适用条件 1 · 人数分支");
  assert.equal(await dialog.locator(".scope-result").innerText(), count);
  await choose("适用条件 1 · 人数关系", "至少");
  await fill("适用条件 1 · 人数门槛", "3");
  assert.match(await dialog.locator(".scope-result").innerText(), /至少 3 人/);
  await click("移除适用条件 1");
  await choose("添加适用条件", "members");
  const pool = "适用条件 1 · 人群";
  await choose(pool, "op:byStatus");
  assert.match(await dialog.innerText(), /状态.*尚未填写/);
  assert.equal(await input(pool + " · 状态").inputValue(), "");
  await choose(pool, "op:inArea");
  await choose(pool + " · 候选", ref("玩家"));
  await choose(pool + " · 区域 · 指代", "未指定");
  await choose(pool + " · 区域 · 所在位置", ref("西侧"));
  await choose(pool + " · 区域 · 对象", ref("塔"));
  const preview = await dialog.locator(".scope-result").innerText();
  assert.match(preview, /西侧塔内的玩家/);
  await shot("scope");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  const saved = await verify();
  assert.equal(renderScope(group(saved).scopeRules, saved.entities), preview);
  const tree = projectStructure(saved).phases[0].mechanics[0].scope!;
  assert.deepEqual(new Set([...elements(tree)].flatMap(n => n.entity ?? [])), new Set(p.entities!.map(e => e.id)));
  await undo();
  assert.deepEqual(await project(), p);
  await reload(saved);
  await click("基础组成");
  await click("适用条件");
  assert.ok((await dialog.innerText()).includes(preview));
  assert.deepEqual(new Set(await dialog.locator("code").allTextContents()), new Set(p.entities!.map(e => e.id)));
  await click("编辑机制条件");
  assert.equal(await input(pool + " · 候选").inputValue(), ref("玩家"));
  await page.keyboard.press("Escape");
  console.log("通过 · 总句的状态缺项提示、位置与对象组合、角色绑定、正文与结构对照、保存、撤销及重开");
}

async function catalogInsertion() {
  const original = await project();
  const answer = (name: string) => dialog.getByRole("button", { name, exact: true }).click();
  const prior = group(original).scopeRules!;
  await lookup("每个对象的参与人数", "带入阶段条件");
  assert.equal(await input("适用条件 1 · 类型").inputValue(), "capacity");
  await answer("取消");
  assert.deepEqual(await project(), original);
  await lookup("队伍人数与职能", "带入机制条件");
  const row = "适用条件 " + (prior.length + 1);
  assert.equal(await input(row + " · 类型").inputValue(), "party");
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "适用条件 2 · 类型");
  await fill(row + " · 数量", "2");
  await answer("保存");
  const updated = await verify();
  assert.deepEqual(group(updated).scopeRules!.slice(0, -1), prior);
  assert.equal(group(updated).scopeRules!.at(-1)!.args.n, "2");
  assert.deepEqual(updated.phases[0].scopeRules, original.phases[0].scopeRules);
  await undo();
  assert.deepEqual(await project(), original);
  await lookup("记录取值", "预览并添加句型");
  assert.match(await dialog.innerText(), /保存的值/);
  await answer("取消");
  assert.deepEqual(await project(), original);
  await lookup("生成对象", "预览并添加句型");
  await answer("插入句型");
  const added = await project();
  assert.deepEqual(group(added).clauses.map(c => c.kind), ["effect", "object"]);
  assert.deepEqual(group(added).clauses[0], group(original).clauses[0]);
  await undo();
  assert.deepEqual(await project(), original);
  await page.locator("button[title=编辑机制信息]").click();
  assert.equal(await dialog.locator(".scope-part").count(), prior.length);
  await answer("取消");
  await click("添加条款");
  assert.equal(await dialog.locator(".template-picker button").count(), 16);
  await page.keyboard.press("Escape");
  console.log("通过 · 由检索预填阶段和机制条件，保留原总句，预览句型，验证取消、保存、撤销与再次打开");
}

async function actions() {
  const p = await project();
  const c = newClause("effect", "两次结算");
  c.time.at = "命中时";
  setExpression(c, "action", { items: [makeAtom("castDamage", { skill: "大冲击", times: "2" })] });
  const m = group(p);
  m.title = "分解演练";
  m.clauses = [c];
  m.cases = [];
  await reload(p);
  const before = await body.innerText();
  await click("拆成两个动作 · 效果");
  assert.equal(await body.innerText(), before);
  const split = await verify();
  assert.deepEqual(group(split).clauses[0].parameters!.action.items.map(a => a.op), ["cast", "direct"]);
  await click("基础组成");
  await click(/编辑.*action-join$/);
  await page.waitForFunction(() => document.activeElement?.id === "field-action-join");
  await choose("效果第 2 项 · 类型", "物理打击");
  assert.match(await body.innerText(), /物理打击/);
  await click("移除效果第 1 项参数");
  assert.ok(check(await project()).some(i => i.message.includes("需先选取或施放")));
  await undo();
  await undo();
  assert.deepEqual(await project(), split);
  await undo();
  assert.deepEqual(await project(), p);
  await lookup("首击或末击修正", "替换效果");
  await choose("效果 · 变化", "减半");
  await click("倍率 × 0.5 · 效果 · 变化");
  assert.equal(await input("效果 · 倍率").inputValue(), "0.5");
  await fill("效果 · 倍率", "1.4");
  assert.match(await body.innerText(), /乘以 1\.4/);
  await reload(await verify());
  await lookup("区域内外参与人数", "用作触发条件");
  const text = await body.innerText();
  await click("展开人数 · 触发条件 · 判定");
  assert.equal(await body.innerText(), text);
  await choose("触发条件 · 人数关系", "恰好");
  await fill("触发条件 · 人数门槛", "3");
  assert.match(await body.innerText(), /恰好 3 人参与/);
  await reload(await verify());
  console.log("通过 · 拆成动作、保持正文、连接定位、独立改值、失效提示、撤销与倍率编辑");
  await lookup("按记录数值计算伤害", "替换效果");
  await lookup("本轮命中次数", "用作效果 · 数值来源");
  await choose("效果 · 数值来源 · 窗口", "上一轮");
  await choose("效果 · 数值来源 · 事件", "word:接触");
  await fill("效果 · 系数", "5");
  assert.match(await body.innerText(), /5 ×上一轮接触次数/);
  await choose("效果 · 数值来源 · 累计值", "伤害量");
  assert.equal(await input("效果 · 数值来源 · 事件").count(), 0);
  assert.match(await body.innerText(), /5 ×上一轮伤害量/);
  await undo();
  assert.match(await body.innerText(), /5 ×上一轮接触次数/);
  await reload(await verify());
  console.log("通过 · 公式引用已有计数，独立更换窗口、事件与系数，切换累计值，撤销及重开");
}

try {
  await page.goto(pathToFileURL(resolve(process.env.MMW_HTML || "dist/index.html")).href);
  await button("逐击选取").waitFor();
  await click("写作指南");
  const report = await download(button("下载基础概念审查表"));
  assert.equal(report.toString(), (await readFile("docs/机制工坊-基础概念审查.md", "utf8")).replaceAll("\r\n", "\n"));
  await page.keyboard.press("Escape");
  await selection();
  await scope();
  await actions();
  await catalogInsertion();
  assert.deepEqual(errors, []);
  console.log("通过 ·", channel, browser.version(), "基础组成全程离线，无外部请求和页面错误");
} catch (error) {
  await shot("failure");
  console.log("页面错误", errors.slice(0, 3), "焦点", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 180)));
  throw error;
} finally {
  await browser.close();
}
