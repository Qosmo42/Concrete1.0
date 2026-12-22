import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Locator } from "playwright";
import { strFromU8, unzipSync } from "fflate";
import { check, dependencies, parseProject } from "../src/domain/checks";
import { strategy } from "../src/domain/export";
import { indexProject, kinds, type Kind, type Project } from "../src/domain/model";
import { parseRules } from "../src/domain/rules";
import { scopeText } from "../src/domain/scopes";
import { examples } from "../src/examples";
import { formalExamples } from "../src/examples/formal";
import { profiles } from "../src/examples/profiles";
import { instanceRules, instances } from "../src/instances";
import { joined } from "./linkedSelection";

const debug = process.env.MMW_DEBUG || join(tmpdir(), "mmw-instance-ui");
await mkdir(debug, { recursive: true });
const channel = process.env.MMW_CHANNEL || "chrome";
const browser = await chromium.launch({ channel, headless: true });
const context = await browser.newContext({ locale: "zh-CN", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
context.setDefaultTimeout(6500);
await context.setOffline(true);
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text().slice(0, 160)); });
page.on("request", request => { if (/^https?:/.test(request.url())) errors.push("非离线请求"); });
const url = pathToFileURL(resolve(process.env.MMW_HTML || "dist/index.html")).href;
const shipped = resolve(process.env.MMW_INSTANCES || "dist/instances");
const dialog = page.locator("dialog[open]").last();
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const click = (name: string | RegExp) => button(name).click();
const field = (name: string) => page.getByLabel(name, { exact: true });
const set = (name: string, text: string) => field(name).fill(text);
const choose = (name: string, value: string) => field(name).selectOption(value);
const escape = () => page.keyboard.press("Escape");
const undo = () => click("撤销 (Ctrl+Z)");
const size = (width: number, height: number) => page.setViewportSize({ width, height });
const shot = (tag: string) => page.screenshot({ path: join(debug, channel + "-instance-" + tag + ".png") });
const search = (name: string) => set("查找跨副本规则", name);
const preview = () => dialog.locator(".sample-clause .rule-text").allTextContents();
const rendered = () => page.locator(".clause-body").allTextContents();
const all = (p: Project) => p.phases.flatMap(phase => phase.mechanics);
const heading = () => dialog.locator(".choice-head h3").innerText();
const open = async (query: string) => {
  await click("通用实例");
  await search(query);
  await click("绑定与预览");
};
async function download(target?: Locator) {
  const wait = page.waitForEvent("download");
  if (target) await target.click();
  else await page.keyboard.press("Control+s");
  const file = await wait;
  const content = await readFile(await file.path());
  await file.delete();
  return content;
}
async function project() {
  return parseProject(JSON.parse((await download()).toString()));
}
async function fresh() {
  await click("工程与示例");
  await click("新建工程");
  await set("副本全名", "未公开演练");
  await set("副本简称", "演练");
  await set("副本 ID", "test_patterns");
  await click("开始编写");
  await page.getByText("从第一条效果开始").waitFor();
}
async function responsive() {
  const issues = await dialog.evaluate(d => [d, ...d.querySelectorAll<HTMLElement>(
    ".dialog-box, .binding-fields, .binding-preview, .scope-builder, .scope-part, .rule-choice, .rule-checks, .dialog-actions, .tuning-group, .binding-status"
  )].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 2).map(e => e.className));
  assert.deepEqual(issues, []);
}
async function apply(label: string) {
  const before = await preview();
  assert.ok(before.length);
  assert.equal(await dialog.locator(".fixed-terms").count(), 0);
  assert.equal(await dialog.locator(".binding-status input[type=checkbox]").count(), 0);
  assert.equal(await button(label).isEnabled(), true, await dialog.locator(".binding-status").innerText());
  await click(label);
  assert.deepEqual(await rendered(), before);
}

async function groupControls() {
  await fresh();
  const initial = await project();
  await open("分组配对与断线留物");
  const extra = "建立配对 · 效果 1 · 第一组 · 并入职业";
  const member = "逐端判定 · 成立时 · 主体 · ";
  assert.match((await preview())[0], /防护与治疗/);
  await choose(extra, "防护");
  assert.match(await dialog.innerText(), /合并职业时，请选择两个不同的职业类别/);
  assert.equal(await button("插入 4 条").isDisabled(), true);
  await choose(extra, "未指定");
  await choose(member + "主体限定", "存活");
  await choose(member + "关联项", "台");
  assert.match((await preview())[0], /4 名防护和 4 名进攻玩家/);
  assert.match((await preview())[3], /该台存活玩家/);
  await size(320, 650);
  await responsive();
  await size(1440, 900);
  await apply("插入 4 条");
  const saved = all(await project())[0].clauses;
  assert.equal(saved[0].parameters!.action.items[0].inputs!.groupA.args.also, undefined);
  assert.deepEqual(saved[3].parameters!.yes.items[0].inputs!.actor.args,
    { which: "该", related: "台", filter: "存活", actor: "玩家" });
  await undo();
  assert.deepEqual(await project(), initial);
  console.log("通过 · 并入职业的重复检查、关联项与成员各自调整、窄屏预览及写入撤销");
}

async function basicSelection() {
  await fresh();
  const initial = await project();
  await click("添加条款");
  await dialog.getByRole("button", { name: "按位置选人", exact: true }).click();
  assert.match((await preview()).join(""), /位于西侧塔内的玩家/);
  await choose("绑定地点「西侧」", "new:东侧");
  const pool = "按位置选人 · 候选集合";
  await choose(pool, "每座塔内的玩家");
  assert.equal(await field(pool + " · 区域 · 指代").evaluate(e => e === document.activeElement), true);
  await choose(pool + " · 区域 · 指代", "每块");
  await choose(pool + " · 区域 · 对象", "平台");
  assert.match((await preview()).join(""), /从每块平台内的玩家中选出位于东侧塔内的玩家/);
  await click("还原参数");
  assert.equal(await field(pool).inputValue(), "全员");
  assert.equal(await field(pool).evaluate(e => e === document.activeElement), true);
  assert.match((await preview()).join(""), /从全员中选出位于东侧塔内的玩家/);
  await choose(pool, "非防护玩家");
  await click("保存实例变体");
  const preset = parseRules(JSON.parse((await download(button("下载规则"))).toString()));
  assert.equal(preset.clauses[0].parameters!.pool.items[0].op, "purpose");
  assert.doesNotMatch(JSON.stringify(preset), /东侧/);
  await click("还原参数");
  await choose("绑定对象「塔」", "new:平台");
  await set("新建「玩家」的目标名称", "甲");
  assert.match((await preview()).join(""), /位于东侧平台内的甲/);
  await size(320, 640);
  await responsive();
  await shot("basic-bind");
  await size(1440, 900);
  await apply("插入 1 条");
  await undo();
  assert.deepEqual(await project(), initial);
  await click("通用实例");
  await search("西塔队员");
  await click("组合对象、位置和玩家");
  assert.doesNotMatch((await preview()).join(""), /西塔队员/);
  await apply("插入 1 条");
  const inserted = await project();
  assert.equal(inserted.entities!.length, 3);
  const clause = all(inserted)[0].clauses[0];
  const details = page.locator(".reference-details");
  await details.locator("summary").click();
  assert.deepEqual(new Set(await details.locator("code").allTextContents()), new Set([...inserted.entities!.map(e => e.id), clause.id]));
  await shot("basic-ids");

  const prefix = "选取规则与数量 · ";
  const object = prefix + "对象或区域";
  const place = object + " · 所在位置";
  const member = prefix + "候选玩家";
  const player = await field(member).inputValue();
  const original = await field(object + " · 对象").inputValue();
  assert.ok([player, original].every(x => x.startsWith("entity:")));
  await choose(place, "new:南侧");
  const south = await field(place).inputValue();
  assert.ok(south.startsWith("entity:"));
  assert.equal(await field(member).inputValue(), player);
  assert.equal(await field(object + " · 对象").inputValue(), original);
  await choose("组合" + place, "relativePoint");
  assert.equal(await field(place + " · 基准").inputValue(), south);
  await set(place + " · 距离", "7");
  assert.match((await rendered()).join(""), /南侧.*7 米处的/);
  await shot("basic-compose");
  await choose(place, "");
  assert.equal(await field(place).inputValue(), south);
  await choose(object, "");
  assert.equal(await field(object).inputValue(), original);
  await choose("组合" + object, "selectedObject");
  assert.equal(await field(object + " · 对象").inputValue(), original);
  await choose(place, south);
  await choose(object + " · 对象", "new:平台");
  await choose("组合" + member, "byStatus");
  await choose(member + " · 状态", "word:标记");
  assert.equal(await field(member + " · 候选").inputValue(), player);
  assert.match((await rendered()).join(""), /南侧平台内的持有「标记」的玩家/);
  await choose(member, "");
  assert.equal(await field(member).inputValue(), player);
  const composed = await project();
  assert.equal(composed.entities!.length, 5);
  assert.equal(all(composed)[0].clauses[0].id, clause.id);
  assert.match((await rendered()).join(""), /南侧平台内的玩家/);
  await click("整组调整");
  await dialog.locator(".local-entities summary").click();
  await choose("绑定地点「南侧」", "new:北侧");
  await apply("应用调整");
  assert.match((await rendered()).join(""), /北侧平台内的玩家/);
  await undo();
  assert.deepEqual(await project(), composed);
  await page.reload();
  await button("整组调整").waitFor();
  assert.deepEqual(await project(), composed);

  await click("添加条款");
  await dialog.getByRole("button", { name: "按位置选人", exact: true }).click();
  await click("插入 1 条");
  await choose(member, "ref:" + clause.id);
  assert.match((await rendered())[1], /「本次名单」中位于.*内的玩家/);
  const next = await project();
  const selected = all(next)[0].clauses[1];
  assert.deepEqual(dependencies(selected), [clause.id]);
  assert.deepEqual(strategy(parseProject(next)), strategy(next));
  assert.equal(check(next).filter(i => i.level === "阻塞").length, 0);
  console.log("通过 · 三项独立绑定、嵌套位置与状态、改绑撤销、原文提示、重载及已有名单引用");
}

async function linkedSelection() {
  const p = structuredClone(joined.project);
  const rows = all(p)[0].clauses;
  const [tower, place, roster, selected] = rows;
  const sample = selected.parameters!.target.items[0];
  sample.args.group = "玩家";
  sample.inputs!.area.args.object = "塔";
  sample.inputs!.area.args.place = "西侧";
  await click("工程与示例");
  await field("打开工程文件").setInputFiles({
    name: "selection.mmw.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(p)),
  });
  await click("检查站位");
  const prefix = "选取规则与数量 · ", object = prefix + "对象或区域 · ";
  for (const [label, source] of [
    [object + "对象", tower], [object + "所在位置", place], [prefix + "候选玩家", roster],
  ] as const) {
    const options = await field(label).locator('option[value^="ref:"]').evaluateAll(nodes => nodes.map(n => n.getAttribute("value")));
    assert.deepEqual(options, ["ref:" + source.id]);
    await choose(label, "ref:" + source.id);
  }
  const detail = page.locator(".reference-details");
  await detail.locator("summary").click();
  assert.deepEqual(new Set(await detail.locator("code").allTextContents()), new Set(rows.slice(0, 4).map(c => c.id)));
  const text = await rendered();
  assert.match(text[3], /「分配名单」中位于「记录位置」的「本轮对象」内的玩家/);
  assert.match(text[4], /对「本次名单」/);
  const saved = await project();
  assert.deepEqual(all(saved)[0].clauses, all(joined.project)[0].clauses);
  await page.reload();
  await button("检查站位").waitFor();
  assert.deepEqual(await rendered(), text);
  await click("导出");
  const zip = unzipSync(await download(button("导出候选包")));
  const json = strFromU8(zip["strategy.json"]);
  assert.deepEqual(JSON.parse(json), strategy(saved));
  for (const line of text) assert.ok(json.includes(line));
  console.log("通过 · 对象、位置、名单按类型各选一条命名结果，三项 ID、重载与候选包五句一致");
}

async function pinnedControls() {
  const canvas = page.locator(".canvas");
  for (const [w, h] of [[1280, 800], [1021, 720], [320, 640]]) {
    await size(w, h);
    await canvas.evaluate(el => { el.scrollTop = el.scrollHeight; });
    for (const label of ["通用实例", "整组调整"]) {
      assert.ok(await button(label).evaluate(b => {
        const rect = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), label + " · " + w);
    }
    if (w > 360) {
      await click("定位选中条款");
      assert.ok(await canvas.evaluate(el => {
        const bar = el.querySelector(".toolbar")!.getBoundingClientRect();
        const clause = el.querySelector(".chosen")!.getBoundingClientRect();
        return clause.top >= bar.bottom && clause.top < el.getBoundingClientRect().bottom;
      }));
    }
  }
  await shot("sticky-320");
  await click("整组调整");
  await dialog.waitFor();
  await escape();
  await size(480, 405);
  assert.equal(await canvas.locator(".toolbar").evaluate(e => getComputedStyle(e).position), "static");
  await size(1440, 900);
  await click("定位选中条款");
  console.log("通过 · 滚动到末尾仍可使用通用实例和整组调整，定位不遮住选中条款，低高度不固定");
}

async function oldDraft() {
  assert.deepEqual(await project(), formalExamples[2].project);
  await click("工程与示例");
  assert.equal(await button("转换旧示例").count(), 0);
  await choose("示例版本", "original");
  await page.locator(".samples button").filter({ hasText: "M11S" }).click();
  const base = await project();
  assert.deepEqual(base, examples[2].project);
  await click("工程与示例");
  await click("转换旧示例");
  await click("全不选");
  await dialog.getByRole("checkbox", { name: /碎心踢/ }).check();
  await shot("convert");
  await click("转换选中 1 组");
  const changed = await project();
  assert.deepEqual(strategy(changed), strategy(base));
  const selected = indexProject(changed).get("hits")!.m;
  assert.equal(selected.clauses[1].parameters?.qualifier.items[0].op, "linkedStatus");
  assert.deepEqual(all(changed).filter(m => m.id !== selected.id), all(base).filter(m => m.id !== selected.id));
  await undo();
  assert.deepEqual(await project(), base);
  console.log("通过 · 旧示例只转换选中组，正文不变，可一次撤销");
}

async function adjustableVariant() {
  await fresh();
  const initial = await project();
  await click("通用实例");
  const list = dialog.locator(".instance-choice");
  assert.equal(await list.count(), 38);
  await choose("筛选实例类别", "触发与计算");
  assert.equal(await list.count(), instances.filter(item => item.family === "触发与计算").length);
  await choose("筛选实例类别", "");
  for (const { project } of examples) for (const m of all(project)) {
    const name = project.duty === "dmu" ? project.short : project.duty.toUpperCase();
    await search(name + m.title);
    const item = instances.find(item => item.id === profiles[m.id][0])!;
    assert.equal(await list.filter({ hasText: item.title }).count(), 1, name + m.title);
  }
  await click("全部");
  await search("M11S碎心踢");
  assert.equal(await heading(), "多轮承接与逐击分摊");
  await dialog.locator(".catalog-filters").getByRole("button", { name: "通用实例", exact: true }).click();
  assert.equal(await list.count(), 1);
  assert.equal(await heading(), "多轮承接与逐击分摊");
  await dialog.locator(".instance-tip summary").click();
  await shot("guide");
  await click(/对照参数版 · M11S/);
  assert.equal(await heading(), "碎心踢");
  await click("绑定与预览");
  assert.equal(await dialog.locator(".fixed-terms").count(), 0);
  assert.match((await preview())[1], /每轮获得增伤/);
  await click("重新选取");
  await click(/换用通用实例/);
  await click("绑定与预览");
  const first = (await preview()).join("");
  assert.doesNotMatch(first, /霸王|碎心踢|大冲击|M11S/);
  assert.match(first, /每轮获得强化状态/);
  await set("新建「施法者」的目标名称", "雾主");
  await set("新建「强化状态」的目标名称", "寒气");
  await set("新建「承接区」的目标名称", "霜圈");
  await set("新建「失败技能」的目标名称", "冰涌");
  await set("轮前强化 · 触发时点 · 总轮数", "2");
  await dialog.locator(".binding-status").getByText(/次数表有 3 项/).waitFor();
  await click("只保留前 2 轮");
  await choose("分摊与缺员 · 成立时 · 分配", "均分");
  await choose("分摊与缺员 · 成立时 · 元素", "冰属性");
  await choose("分摊与缺员 · 否则 · 元素", "冰属性");
  await click("调参数 · 生成承接区");
  assert.equal(await dialog.locator(".tuning-group:focus").getAttribute("data-step"), "1");
  await set("生成承接区 · 数量与对象 · 半径", "7");
  const changed = (await preview()).join("");
  for (const part of ["雾主获得", "每轮获得寒气", "半径 7 米的霜圈", "各轮依次判定 5、6 次", "均分本次冰属性", "冰涌"]) assert.ok(changed.includes(part), part);
  await shot("rebind");
  await click("保存实例变体");
  await set("规则名称", "两轮均分");
  assert.doesNotMatch(await dialog.locator(".variant-preview").innerText(), /寒气|雾主|冰涌|霜圈|M11S|碎心踢/);
  const body = await download(button("下载规则"));
  const variant = parseRules(JSON.parse(body.toString()));
  assert.equal(variant.instance, true);
  assert.equal(variant.clauses[1].parameters!.object.items[0].args.radius, "7");
  assert.doesNotMatch(body.toString(), /寒气|雾主|冰涌|霜圈|M11S|碎心踢/);
  await click("保存实例变体");
  await set("规则名称", "两轮均分");
  await click("保存到收藏");
  await apply("插入 4 条");
  const inserted = await project();
  assert.equal(all(inserted)[0].title, "多轮承接与逐击分摊");
  assert.equal(all(inserted)[0].cases.length, 2);
  await undo();
  assert.deepEqual(await project(), initial);
  await click("重做 (Ctrl+Shift+Z)");
  assert.deepEqual(await project(), inserted);

  await click("跨副本复用");
  await click(/^收藏\s*1$/);
  assert.equal(await heading(), "两轮均分");
  await field("选择来源文件").setInputFiles({ name: "两轮均分.mmw.rules.json", mimeType: "application/json", buffer: body });
  await dialog.locator(".choice-head small").filter({ hasText: "两轮均分.mmw.rules.json" }).waitFor();
  await click("绑定与预览");
  const alias = field("结果名「本击参与者」");
  assert.equal(await alias.inputValue(), "本击参与者（2）");
  await choose("写入位置", "new");
  assert.equal(await alias.inputValue(), "本击参与者");
  await set("结果名「本击参与者」", "本次承接人");
  await choose("写入位置", "current");
  assert.equal(await alias.inputValue(), "本次承接人");
  await choose("写入位置", "new");
  assert.equal(await alias.inputValue(), "本次承接人");
  assert.equal(await button("按原名匹配或新建").count(), 0);
  await field("分摊与缺员 · 成立时 · 分配").waitFor({ state: "visible" });
  assert.equal(await field("分摊与缺员 · 成立时 · 分配").inputValue(), "均分");
  await apply("新建并插入");
  const two = await project();
  assert.equal(all(two).length, 2);
  assert.deepEqual(all(two)[0], all(inserted)[0]);
  await click("整组调整");
  await dialog.locator(".local-entities summary").click();
  await choose("绑定状态「强化状态」", "+");
  await set("新建「强化状态」的目标名称", "第二组强化");
  await set("逐击选取 · 判定间隔", "1.5");
  await choose("分摊与缺员 · 成立时 · 分配", "分摊");
  await set("分摊与缺员 · 人数", "2");
  assert.equal(await button("应用调整").isEnabled(), false);
  await dialog.getByText(/预期成立，当前不成立/).waitFor();
  await set("分摊与缺员 · 人数", "1");
  await set("生成承接区 · 数量与对象 · 半径", "0");
  assert.equal(await button("应用调整").isEnabled(), false);
  await set("生成承接区 · 数量与对象 · 半径", "9");
  await shot("parameters");
  await apply("应用调整");
  const edited = await project();
  assert.deepEqual(all(edited)[0], all(two)[0]);
  const text = (await rendered()).join("");
  for (const part of ["每轮获得第二组强化", "半径 9 米", "间隔 1.5 秒", "分摊本次冰属性"]) assert.ok(text.includes(part), part);
  await page.reload();
  await button("整组调整").waitFor();
  assert.deepEqual(await project(), edited);
  await click("整组调整");
  await click("另存为通用实例");
  assert.match(await dialog.locator(".variant-preview").innerText(), /强化状态/);
  await shot("post-variant");
  await dialog.locator(".slot-names summary").click();
  await set("占位名 · 状态 · 强化状态", "");
  assert.equal(await button("下载规则").isEnabled(), false);
  await set("占位名 · 状态 · 强化状态", "轮次增幅");
  assert.match(await dialog.locator(".variant-preview").innerText(), /每轮获得轮次增幅/);
  const independent = await download(button("下载规则"));
  const retuned = parseRules(JSON.parse(independent.toString()));
  assert.doesNotMatch(independent.toString(), /雾主|寒气|第二组强化|冰涌|霜圈|碎心踢|本次承接人/);
  assert.equal(retuned.clauses[1].parameters!.object.items[0].args.radius, "9");
  assert.equal(retuned.clauses[2].values.interval, "1.5");
  assert.ok(retuned.entities.some(e => e.name === "轮次增幅"));
  assert.equal(retuned.clauses[3].parameters!.yes.items[0].args.distribution, "分摊");
  await escape();
  assert.deepEqual(await project(), edited);
  await click("跨副本复用");
  await click("本工程");
  await click("全不选");
  await dialog.locator(".rule-checks label").filter({ hasText: "生成承接区" }).click();
  await dialog.locator(".choice-status input[type=checkbox]").check();
  await click("收藏或下载");
  await click("将选中条款另存为通用实例");
  await click("返回保存来源规则");
  assert.equal(await field("规则名称").inputValue(), all(edited)[1].title);
  await click("将选中条款另存为通用实例");
  const part = parseRules(JSON.parse((await download(button("下载规则"))).toString()));
  assert.equal(part.instance, true);
  assert.equal(part.clauses.length, 2);
  assert.equal(part.external.length, 0);
  assert.equal(part.clauses[1].parameters!.object.items[0].args.radius, "9");
  assert.doesNotMatch(JSON.stringify(part), /雾主|寒气|第二组强化|冰涌|霜圈/);
  await escape();
  assert.deepEqual(await project(), edited);
  await click("分摊与缺员");
  await choose("成立时追加动作", "op:damage");
  await choose("成立时追加动作", "op:death");
  await choose("成立时第 3 项连接方式", "随后");
  const appended = await project();
  const yes = all(appended)[1].clauses[3].parameters!.yes;
  assert.deepEqual(yes.links, ["同时", "随后"]);
  assert.match((await rendered())[3], /，同时.+，随后令全员死亡/);
  await click("上移成立时第 3 项");
  assert.match((await rendered())[3], /，同时令全员死亡，随后/);
  await click("移除成立时第 2 项参数");
  assert.equal(all(await project())[1].clauses[3].parameters!.yes.items.length, 2);
  await open("多轮承接");
  assert.match((await preview())[1], /半径 4 米/);
  await escape();
  console.log("通过 · 原名定位通用组、重绑与轮次同步、变体重读、插入后局部改绑、换参、重排和删除动作");
}

async function conditions() {
  await fresh();
  const before = await project();
  await open("单人承接");
  await set("新建「塔」的目标名称", "水晶");
  await choose("适用条件 1 · 适用性", "只判");
  await choose("添加适用条件", "party");
  await set("适用条件 2 · 数量", "9");
  assert.equal(await button("插入 4 条").isEnabled(), false);
  await set("适用条件 2 · 数量", "2");
  await click("上移适用条件 2");
  const effect = dialog.locator(".binding-preview .rule-context");
  assert.match(await effect.innerText(), /含 2 名治疗判读。只判每水晶恰有 1 人/);
  await click("保存实例变体");
  const body = await download(button("下载规则"));
  const rules = parseRules(JSON.parse(body.toString()));
  assert.equal(rules.context?.mechanicRules?.length, 2);
  assert.doesNotMatch(body.toString(), /水晶/);
  for (const [width, height] of [[1440, 900], [1024, 768], [820, 720], [600, 710], [390, 844], [320, 640]]) {
    await size(width, height);
    await responsive();
    if (width === 320 || width === 1440) await shot("scope-" + width);
  }
  await click("查看写入预览");
  await apply("插入 4 条");
  const inserted = await project();
  const scope = scopeText(all(inserted)[0], inserted.entities);
  assert.match(scope, /含 2 名治疗判读。只判每水晶恰有 1 人/);
  await click("整组调整");
  await click("移除适用条件 1");
  await dialog.locator(".local-entities summary").click();
  await choose("绑定对象「水晶」", "+");
  await set("新建「水晶」的目标名称", "晶柱");
  await click("查看调整预览");
  assert.equal(await effect.innerText(), "只判每晶柱恰有 1 人承接的现场。");
  await click("调参数 · 独立生成");
  await responsive();
  await shot("jump-320");
  await click("另存为通用实例");
  await responsive();
  await shot("variant-320");
  await escape();
  await apply("应用调整");
  const after = await project();
  assert.equal(scopeText(all(after)[0], after.entities), "只判每晶柱恰有 1 人承接的现场。");
  await size(1440, 900);
  await undo();
  assert.deepEqual(await project(), inserted);
  await undo();
  assert.deepEqual(await project(), before);
  console.log("通过 · 总句组合、错误拦截、排序、变体保存、窄屏改绑和两次整批撤销");
}

async function quotaLinks() {
  await fresh();
  await open("承接人数的三路分支");
  const before = await preview();
  await choose("添加适用条件", "party");
  const use = field("追加在现有机制总句之后");
  assert.equal(await use.isChecked(), true);
  await click("保存实例变体");
  const withCondition = parseRules(JSON.parse((await download(button("下载规则"))).toString()));
  assert.equal(withCondition.context!.mechanicRules![0].op, "party");
  await use.uncheck();
  await click("保存实例变体");
  const withoutCondition = parseRules(JSON.parse((await download(button("下载规则"))).toString()));
  assert.equal(withoutCondition.context, undefined);
  await set("足额时全选 · 人数", "3");
  await shot("quota");
  await click("三路判定统一为 3 人");
  assert.equal(await field("缺额时另选 · 人数").inputValue(), "3");
  assert.equal(await field("超员时抽取 · 人数").inputValue(), "3");
  assert.match((await preview())[2], /二人关入/);
  await click("三处取人数改为 3 人");
  assert.match((await preview())[2], /三人/);
  assert.equal(await button("插入 5 条").isEnabled(), false);
  await dialog.locator(".binding-status").getByText(/预期成立，当前不成立/).first().waitFor();
  await click("还原参数");
  assert.deepEqual(await preview(), before);
  await apply("插入 5 条");
  const saved = all(await project())[0];
  assert.equal(saved.scopeRules, undefined);
  assert.equal(saved.cases.length, 3);
  await click("整组调整");
  await set("缺额时另选 · 人数", "4");
  await click("三路判定统一为 4 人");
  await click("三处取人数改为 4 人");
  assert.equal(await button("应用调整").isEnabled(), false);
  await dialog.locator(".binding-status input").check();
  await click("应用调整");
  assert.deepEqual(all(await project())[0].cases, saved.cases);
  await undo();
  assert.deepEqual(all(await project())[0], saved);
  console.log("通过 · 组合和取消适用条件，三路人数两步同步、还原与保留原判例");
}

async function relatedFields() {
  await fresh();
  await open("连续取点与原位爆发");
  await choose("原位爆发 · 范围形状", "扇形");
  assert.ok(await button("插入 2 条").isDisabled());
  await choose("原位爆发 · 朝向", "正北");
  await set("原位爆发 · 完整开角", "120");
  assert.match((await preview())[1], /朝正北.+开角 120°/);
  await choose("原位爆发 · 范围形状", "环形");
  await set("原位爆发 · 内半径", "2");
  await set("原位爆发 · 外半径", "7");
  await click("保存实例变体");
  const ring = parseRules(JSON.parse((await download(button("下载规则"))).toString()));
  assert.equal(ring.clauses[1].values.angle, "");
  assert.equal(ring.clauses[1].values.radius, "");
  await choose("原位爆发 · 范围形状", "扇形");
  assert.equal(await field("原位爆发 · 完整开角").inputValue(), "120");
  await apply("插入 2 条");
  await click("整组调整");
  await choose("原位爆发 · 范围形状", "直线");
  await set("原位爆发 · 全宽", "4");
  await set("原位爆发 · 长度", "20");
  assert.match((await preview())[1], /宽 4 米、长 20 米/);
  await click("还原参数");
  assert.equal(await field("原位爆发 · 范围形状").inputValue(), "扇形");
  assert.equal(await field("原位爆发 · 完整开角").inputValue(), "120");
  await escape();
  await fresh();
  await open("切换场地与信号可见性");
  await choose("切场后隐藏 · 可见性", "限制可见距离");
  assert.equal(await button("插入 2 条").isEnabled(), false);
  await set("切场后隐藏 · 距离或例外 · 距离", "18");
  await choose("切场后隐藏 · 距离或例外 · 可见区域", "外");
  assert.match((await preview())[0], /仅限 18 米外/);
  await click("还原参数");
  assert.equal(await field("切场后隐藏 · 距离或例外 · 距离").count(), 0);
  await choose("切场后隐藏 · 可见性", "限制可见距离");
  await set("切场后隐藏 · 距离或例外 · 距离", "11");
  await apply("插入 2 条");
  console.log("通过 · 在同一窗口内修改形状、朝向、尺寸与可见距离，隐藏的试填尺寸不随实例写出");
}

async function selectNote(raw: string) {
  await click("添加对照资料");
  await set("资料正文", raw);
  await click("加入对照窗");
  const paper = page.locator(".reader-paper");
  await paper.getByText(raw).waitFor();
  const original = await project();
  await paper.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await button("查实例").waitFor();
  return original;
}

async function excerptLookup() {
  await fresh();
  await click("资料对照");
  const raw = "「本塔囚徒」不能离开该笼，每隔 6 秒受到一次伤害。";
  const original = await selectNote(raw);
  await size(320, 640);
  assert.equal(await page.locator(".excerpts").evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  await click("查实例");
  assert.equal(await heading(), "单人承接与限时禁锢");
  assert.equal(await field("查找跨副本规则").inputValue(), raw);
  assert.match(await dialog.locator(".reading-guide").innerText(), /每隔 3 秒/);
  await responsive();
  await shot("excerpt-320");
  await size(1440, 900);
  await shot("excerpt");
  await click("从原句 019 只选「限制离开」并带上来源");
  assert.equal(await dialog.locator(".rule-checks input:checked").count(), 1);
  assert.equal(await dialog.locator(".choice-status input").isChecked(), true);
  assert.ok(await dialog.locator(".rule-checks input:focus").count());
  await click("绑定与预览");
  assert.equal((await preview()).length, 2);
  assert.match((await preview())[1], /每隔 3 秒/);
  assert.ok((await dialog.locator(".excerpt-preview").innerText()).includes(raw));
  await click("调参数 · 限制离开");
  await size(320, 640);
  await responsive();
  await click("取 6秒填入限制离开 · 效果 2 · 时长");
  await shot("excerpt-tune-320");
  await size(1440, 900);
  await click("调参数 · 限制离开");
  await shot("excerpt-tune");
  assert.match((await preview())[1], /每隔 6 秒/);
  await apply("插入 2 条");
  const next = await project();
  assert.deepEqual(next.materials, original.materials);
  assert.doesNotMatch(JSON.stringify(strategy(next)), /本塔囚徒/);
  await undo();
  assert.deepEqual(await project(), original);
  const multiple = await selectNote("“西塔队员”不能离开该笼, 每隔 6 秒受到一次伤害。另一个阶段设为 7 秒，2 人。");
  await click("查实例");
  await click("从原句 019 只选「限制离开」并带上来源");
  await click("绑定与预览");
  const seconds = "从选文选择限制离开 · 效果 2 · 时长";
  assert.deepEqual(await field(seconds).locator("option").allTextContents(), ["选文数值", "6 秒", "7 秒"]);
  assert.equal(await button("取 2人填入适用条件 1 · 数量").count(), 1);
  await choose(seconds, "7");
  assert.match((await preview())[1], /每隔 7 秒/);
  assert.doesNotMatch((await preview()).join(""), /西塔队员/);
  await escape();
  assert.deepEqual(await project(), multiple);

  await click("通用实例");
  await search("距离排序无并列");
  assert.match(await dialog.locator(".reading-guide").innerText(), /排序并列处理/);
  await search("锁定的两人");
  assert.ok(await dialog.locator(".instance-choice").count() >= 2);
  await search("头目先在脚下布下印记，接下来由两名队友分摊，结束后向外击退。");
  await size(320, 640);
  await responsive();
  await click("用“分摊”查实例");
  assert.equal(await field("查找跨副本规则").inputValue(), "分摊");
  assert.ok(await dialog.locator(".instance-choice").count() >= 2);
  await size(1440, 900);
  await escape();
  console.log("通过 · 资料选文定位、原句及总句对照、选择条款和来源、不同数值手动核定、原文隔离与撤销");
}

async function buildBySelection() {
  await fresh();
  await page.evaluate(() => {
    document.body.dataset.typed = "";
    document.addEventListener("beforeinput", e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        document.body.dataset.typed = e.target.id || e.target.getAttribute("aria-label") || "手写";
      }
    });
  });
  const add = async (kind: Kind, time = "咏唱结束时") => {
    await click("添加条款");
    await dialog.locator(`[data-kind="${kind}"]`).click();
    await dialog.waitFor({ state: "hidden" });
    if (kind !== "see" && time) await choose("触发时点选项", "word:" + time);
  };
  const last = async () => all(await project())[0].clauses.at(-1)!.id;
  await add("select", "点名时");
  await choose("候选集合选项", "word:全员");
  await choose("选取规则与数量选项", "op:aggro");
  await choose("常用结果名", "word:本次目标");
  const targets = await last();
  await add("count", "");
  await choose("时序关系", "同时");
  await choose("关联事件", targets);
  await choose("名单来源", targets);
  await choose("发生范围选项", "word:本次");
  await click("增加人数");
  await choose("成立时选项", "op:share");
  await choose("成立时 · 参与者", "ref:" + targets);
  await choose("否则选项", "op:damage");
  await add("object");
  await choose("生成位置选项", "word:场地北侧");
  await choose("数量与对象选项", "op:circle");
  await choose("常用结果名", "word:本轮塔");
  const tower = await last();
  await add("repeat", "判定时");
  await click("增加判定间隔");
  await click("加一轮");
  await click("增加第 1 轮次数");
  await choose("每次判定时选项", "op:gather");
  await choose("每次判定时 · 区域", "ref:" + tower);
  await choose("常用结果名", "word:本击参与者");
  await add("record", "咏唱开始时");
  await choose("记录对象选项", "word:每名玩家");
  assert.equal(await field("记录对象参数类型").evaluate(e => e === document.activeElement), true);
  await choose("保存的值选项", "word:当前位置");
  await choose("常用结果名", "word:本次位置");
  await page.getByRole("combobox", { name: "结果类型", exact: true }).selectOption("位置");
  const record = await last();
  await add("read");
  await choose("引用条款", record);
  await choose("发生范围选项", "word:本次");
  await choose("读取内容选项", "op:readProperty");
  await choose("效果选项", "op:warp");
  await choose("效果 · 终点", "ref:" + record);
  await add("effect");
  await choose("效果选项", "op:damage");
  await choose("效果追加动作", "op:removeAll");
  await choose("效果组合方式", "随后");
  const action = await last();
  await add("reuse", "施放时");
  await choose("引用条款", action);
  await choose("本次参数变更选项", "op:replaceTimes");
  await click("增加本次参数变更 · 次数");
  await add("see");
  await choose("引用条款", action);
  await choose("发生范围选项", "word:本次");
  await add("status", "命中时");
  await choose("持有者选项", "word:受击者");
  await choose("层数说明选项", "op:layers");
  await choose("状态名选项", "word:增伤");
  await choose("持续时间或终点选项", "op:duration");
  await choose("属性或触发效果选项", "op:modify");
  await add("vision", "咏唱开始时");
  await choose("观察者选项", "word:全员");
  await choose("信号选项", "word:范围预兆");
  await add("branch", "判定时");
  await choose("判定条件选项", "op:actorTest");
  await choose("判定条件追加条件", "op:hasStatus");
  await choose("判定条件第 2 项 · 状态", "word:增伤");
  await choose("成立时选项", "op:setHP");
  await add("area");
  await choose("原点选项", "word:场心");
  await click("增加半径");
  await choose("范围内的效果选项", "op:share");
  await add("contact", "判定时");
  await choose("对象选项", "word:玩家");
  await choose("区域或对象选项", "word:该塔");
  await choose("效果选项", "op:warp");
  await add("input", "判定时");
  await choose("行动者选项", "word:玩家");
  await choose("效果选项", "op:push");
  const written = await project();
  const list = all(written)[0].clauses;
  assert.deepEqual(new Set(list.map(c => c.kind)), new Set(kinds.filter(k => k !== "text")));
  assert.deepEqual(check(written).filter(i => i.level === "阻塞"), []);
  await click("整组调整");
  await choose("添加适用条件", "ties");
  await click("另存为通用实例");
  const data = await download(button("下载规则"));
  const pack = parseRules(JSON.parse(data.toString()));
  assert.equal(pack.instance, true);
  assert.equal(pack.clauses.length, 15);
  assert.equal(pack.context!.mechanicRules![0].op, "ties");
  assert.equal(pack.external.length, 0);
  assert.equal(await page.locator("body").getAttribute("data-typed"), "");
  await escape();
  assert.deepEqual(await project(), written);
  await fresh();
  await click("跨副本复用");
  await field("选择来源文件").setInputFiles({ name: "selection.mmw.rules.json", mimeType: "application/json", buffer: data });
  await dialog.locator(".choice-head small").filter({ hasText: "selection.mmw.rules.json" }).waitFor();
  await click("绑定与预览");
  await apply("插入 15 条");
  const copy = await project();
  assert.deepEqual(check(copy).filter(i => i.level === "阻塞"), []);
  assert.equal(all(copy)[0].scopeRules![0].op, "ties");
  assert.deepEqual(all(copy)[0].clauses.map(c => c.kind), list.map(c => c.kind));
  console.log("通过 · 从空白逐一新建全部 15 类结构化条款及总句，全程只选取和步进，另存实例并在新工程回读");
}

async function allInstances() {
  await fresh();
  for (const [i, item] of instances.entries()) {
    await click("通用实例");
    await dialog.locator(".instance-choice").nth(i).click();
    assert.equal(await heading(), item.title);
    await click("绑定与预览");
    if (i) await choose("写入位置", "new");
    await responsive();
    const rules = instanceRules(item);
    const action = i ? "新建并插入" : `插入 ${rules.clauses.length} 条`;
    assert.equal((await preview()).length, rules.clauses.length, item.id);
    await apply(action);
    const written = await project();
    const group = all(written)[i];
    assert.equal(group.title, item.title);
    assert.equal(group.cases.length, rules.cases.length);
    assert.equal(group.clauses.length, rules.clauses.length);
    const local = new Set(group.clauses.map(c => c.id));
    for (const c of group.clauses) for (const ref of dependencies(c)) assert.ok(local.has(ref), item.id);
    assert.deepEqual(check(written).filter(row => row.level === "阻塞" || row.field === "cases"), []);
  }
  const p = await project();
  assert.equal(indexProject(p).size, 115);
  assert.equal(all(p).flatMap(m => m.cases).length, 11);
  assert.equal(all(p).flatMap(m => m.scopeRules ?? []).length, 11);
  assert.equal(all(p).flatMap(m => m.clauses.filter(c => c.gap)).length, 16);
  await page.reload();
  await button("整组调整").waitFor();
  assert.deepEqual(await project(), p);
  await click("导出");
  await dialog.getByRole("checkbox").check();
  const zip = unzipSync(await download(button("导出候选包")));
  assert.deepEqual(JSON.parse(strFromU8(zip["strategy.json"])), strategy(p));
  assert.doesNotMatch(strFromU8(zip["strategy.json"]), /M11S|碎心踢|霸王|极限浪波|时空重现|undefined|NaN|〔缺少实体〕|linkedStatus/);
  console.log("通过 · 逐组比较 38 个实例的预览与写入，累计 115 条、11 个人数判例和 11 个总句条件，重载与候选包一致");

  await fresh();
  const initial = await project();
  for (const item of instances) {
    await click("跨副本复用");
    const filename = item.id + ".mmw.rules.json";
    await field("选择来源文件").setInputFiles(join(shipped, filename));
    await dialog.locator(".choice-head small").filter({ hasText: filename }).waitFor();
    assert.equal(await heading(), item.title);
    await click("绑定与预览");
    const rules = instanceRules(item);
    assert.equal(await button("按原名匹配或新建").count(), 0);
    assert.equal(await button("保存实例变体").count(), 1);
    await apply(`插入 ${rules.clauses.length} 条`);
    await undo();
    assert.deepEqual(await project(), initial);
  }
  console.log("通过 · 逐份导入 38 个独立实例，逐项核对预览，插入后撤销还原整个工程");
}

try {
  await page.goto(url);
  await button("逐击选取").waitFor();
  await pinnedControls();
  await click("写作指南");
  assert.deepEqual(await download(button("下载逐项复核表")), await readFile("docs/机制工坊-通用实例与复核.md"));
  await escape();
  await oldDraft();
  await adjustableVariant();
  await conditions();
  await quotaLinks();
  await relatedFields();
  await excerptLookup();
  await buildBySelection();
  await allInstances();
  await groupControls();
  await basicSelection();
  await linkedSelection();
  assert.deepEqual(errors, []);
  console.log("通过 ·", channel, browser.version(), "实例功能离线，无脚本错误与外部请求");
} catch (error) {
  await shot("failure");
  console.log("页面错误", errors.slice(0, 3));
  console.log("焦点", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 220)));
  throw error;
} finally {
  await browser.close();
}
