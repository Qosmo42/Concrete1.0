import assert from "node:assert/strict";
import { chromium, type Locator, type Page } from "playwright";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { newProject, indexProject, kinds, fileLimit, type Project, type Kind } from "../src/domain/model";
import { parseProject, check } from "../src/domain/checks";
import { markdown, strategy } from "../src/domain/export";
import { examples } from "../src/examples";
import { formalExamples } from "../src/examples/formal";

const directory = process.env.MMW_DEBUG ?? join(tmpdir(), "mmw-browser");
await mkdir(directory, { recursive: true });
const channel = process.env.MMW_CHANNEL || "chrome";
const browser = await chromium.launch({ headless: true, channel });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN", reducedMotion: "reduce" });
const errors: string[] = [];
ctx.setDefaultTimeout(5500);
ctx.on("page", p => {
  p.on("pageerror", e => errors.push(e.message));
  p.on("request", r => { if (/^https?:/u.test(r.url())) errors.push("不应联网 " + r.url()); });
});
await ctx.setOffline(true);
const page = await ctx.newPage();
const location = pathToFileURL(resolve(process.env.MMW_HTML || "dist/index.html")).href;
const dialog = page.locator("dialog[open]").last();
const reader = page.locator(".reader");
const paper = page.locator(".reader-paper");
const highlighted = () => paper.locator("mark").evaluateAll(nodes => nodes.map(n => n.textContent).join(""));
const body = page.locator(".chosen .clause-body");
const btn = (name: string | RegExp, root: Page | Locator = page) =>
  root.getByRole("button", { name, exact: typeof name === "string" });
const label = (name: string) => page.getByLabel(name, { exact: true });
const click = async (name: string | RegExp) => btn(name).click();
const confirm = async () => btn("确认", dialog).click();
const pick = async (name: string, value: string) => page.getByRole("combobox", { name, exact: true }).selectOption(value);
const shot = async (name: string) => page.screenshot({ path: join(directory, channel + "-" + name + ".png") });
async function download(target: Locator) {
  const done = page.waitForEvent("download");
  await target.click();
  const file = await done;
  assert.equal(await file.failure(), null);
  return readFile(await file.path());
}
async function current() {
  return parseProject(JSON.parse((await download(btn(/下载工程/))).toString()));
}
async function load(project: Project) {
  await click("工程与示例");
  await label("打开工程文件").setInputFiles({
    name: "sample.mmw.json", buffer: Buffer.from(JSON.stringify(project)), mimeType: "application/json",
  });
  await dialog.waitFor({ state: "hidden" });
}
async function noOverflow() {
  const list = ".app, .workspace, .reader, .reader-controls, .reader-title, .reader-paper, .excerpts, .inspector-scroll, .field, .parameter-block, .topbar";
  const tooWide = await page.locator(list).evaluateAll(nodes => nodes
    .filter(n => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2).map(n => [n.className, n.scrollWidth, n.clientWidth]));
  assert.deepEqual(tooWide, []);
}
async function selectExcerpt(text: string) {
  await paper.evaluate((el, text) => {
    const start = el.textContent!.indexOf(text);
    if (start === -1) throw Error("资料中没有预期选文 " + text);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const selection = getSelection()!;
    const range = new Range();
    let offset = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const end = offset + n.textContent!.length;
      if (offset <= start && end > start) range.setStart(n, start - offset);
      if (end >= start + text.length) {
        range.setEnd(n, start + text.length - offset);
        break;
      }
      offset = end;
    }
    selection.removeAllRanges();
    selection.addRange(range);
  }, text);
  await btn("清除选文").waitFor();
}
async function drag(name: string, dx: number, dy: number) {
  const box = (await btn(name).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}
async function readAndResize() {
  await page.goto(location);
  await paper.waitFor();
  await noOverflow();
  assert.match(await paper.innerText(), /碎心踢/);
  const initial = (await reader.boundingBox())!;
  await paper.press("Control+=");
  assert.equal(await paper.evaluate(el => getComputedStyle(el).fontSize), "15.75px");
  await paper.dispatchEvent("wheel", { ctrlKey: true, deltaY: 100, cancelable: true });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".reader-paper")!).fontSize === "15px");
  await click("放大资料字号");
  assert.equal(await paper.evaluate(el => getComputedStyle(el).fontSize), "15.75px");
  await drag("调整资料窗高度", 0, 70);
  assert.equal((await reader.boundingBox())!.height, initial.height + 70);
  await btn("调整资料窗高度").press("ArrowUp");
  assert.equal((await reader.boundingBox())!.height, initial.height + 58);
  await click("浮动资料窗");
  const a = (await reader.boundingBox())!;
  await drag("移动资料窗", 127, 88);
  await drag("调整资料窗大小", 52, 90);
  const b = (await reader.boundingBox())!;
  assert.deepEqual(b, { x: a.x + 127, y: a.y + 88, width: a.width + 52, height: a.height + 90 });
  await shot("floating");
  await click("最大化资料窗");
  assert.ok((await reader.boundingBox())!.width > 1400);
  await page.keyboard.press("Escape");
  assert.deepEqual(await reader.boundingBox(), b);
  await click("最小化资料窗");
  assert.ok(!await reader.isVisible());
  assert.equal(await btn(/撤销/).isDisabled(), true);
  await page.keyboard.press("Alt+r");
  assert.deepEqual(await reader.boundingBox(), b);
  await page.reload();
  await paper.waitFor();
  assert.deepEqual(await reader.boundingBox(), b);
  await click("停靠资料窗");
  await click(/恢复资料字号/);
  assert.equal((await reader.boundingBox())!.height, initial.height + 58);
  await click("定位本机制");
  assert.equal(await highlighted(), "碎心踢");
  await label("跟随").check();
  await label("搜索机制或条款").fill("流星雨");
  await page.locator(".tree-leaf").first().click();
  assert.equal(await highlighted(), "流星雨");
  await label("跟随").uncheck();
  await label("搜索机制或条款").fill("碎心踢");
  await page.locator(".tree-leaf").first().click();
  await click("逐击选取");
  console.log("通过 · 资料随动、缩放、鼠标拖动、方向键、浮动/停靠、最大化和最小化、偏好独立持久化");
}

async function materials() {
  await click("添加对照资料");
  const open = label("打开本地文本");
  await open.setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from([0xff, 0xfe, 0]) });
  await dialog.getByRole("alert").waitFor();
  assert.match(await dialog.innerText(), /UTF-8/);
  const head = "观察稿\r\n  甲\t乙   \r\n下一行";
  const privateText = "独立资料_232903";
  const raw = "\uFEFF" + head + "\r\n6\r\n" + privateText + "\r\n<img src=x onerror=alert(123)>\r\n" +
    "[0]+ 测试\r\n" + "甲".repeat(2060) + "跨段上\t\r\n  跨段下\r\n" + "一段观察。\r\n".repeat(720) + "[0]+ 完";
  await open.setInputFiles({ name: "现场节选.md", mimeType: "text/markdown", buffer: Buffer.from(raw) });
  await click("加入对照窗");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await paper.locator("img").count(), 0);
  assert.ok((await paper.textContent())!.includes("<img src="));
  assert.equal(await paper.textContent(), raw.slice(1).replaceAll("\r\n", "\n"));
  assert.ok(await paper.locator(".paper-block").count() >= 3);
  const cross = "跨段上\t\n  跨段下";
  await selectExcerpt(cross);
  assert.equal(await page.evaluate(() => getSelection()!.getRangeAt(0).toString()), cross);
  await click("建原文条款");
  const across = await current();
  assert.equal(indexProject(across).get("hits")!.m.clauses[3].values.text, "跨段上\t\r\n  跨段下");
  await click(/撤销/);
  const project = await current();
  assert.equal(project.materials![0].text, raw);
  assert.ok(!markdown(project, true).includes(privateText));
  await click("导出");
  const shared = parseProject(JSON.parse((await download(btn(/另存工程 · 移除对照资料/))).toString()));
  assert.deepEqual(shared, formalExamples[2].project);
  assert.deepEqual(await current(), project);
  await click("导出");
  if (await dialog.getByRole("checkbox").count()) await dialog.getByRole("checkbox").check();
  const pack = unzipSync(await download(btn("导出候选包")));
  assert.ok(!strFromU8(pack["strategy.json"]).includes(privateText));
  assert.deepEqual(JSON.parse(strFromU8(pack["strategy.json"])), strategy(formalExamples[2].project));
  await paper.press("Control+f");
  await label("查找资料").fill("[0]+");
  assert.equal(await highlighted(), "[0]+");
  assert.match(await page.locator(".reader-controls").innerText(), /1 \/ 2/);
  await label("查找资料").press("Enter");
  assert.match(await page.locator(".reader-controls").innerText(), /2 \/ 2/);
  assert.ok(await paper.evaluate(el => el.scrollTop > 800));
  await label("查找资料").press("Shift+Enter");
  await label("查找资料").press("Escape");
  await paper.evaluate(el => { el.scrollTop = 871; });
  await page.waitForFunction(() => document.querySelector(".progress")!.textContent !== "0%");
  await click("最小化资料窗");
  await click("资料对照");
  assert.ok(Math.abs((await paper.evaluate(el => el.scrollTop)) - 871) < 3);
  await page.reload();
  await paper.waitFor();
  assert.ok(Math.abs((await paper.evaluate(el => el.scrollTop)) - 871) < 3);
  await paper.evaluate(el => { el.scrollTop = 0; });
  await selectExcerpt("6");
  await click("取选文填入判定间隔");
  await btn("取消", dialog).click();
  assert.equal(await label("判定间隔").inputValue(), "2");
  await click("取选文填入判定间隔");
  await confirm();
  assert.match(await body.innerText(), /间隔 6 秒/);
  await click(/撤销/);
  await click("清除选文");
  await click("查找资料内容");
  await label("查找资料").fill("乙");
  const quoted = "  甲\t乙   \n下一行";
  await selectExcerpt(quoted);
  await click("摘作依据");
  assert.equal(await page.getByRole("textbox", { name: "条款依据", exact: true }).inputValue(), "现场节选.md · 第 2–3 行\n" + quoted);
  const saved = await current();
  assert.ok(indexProject(saved).get("hits")!.c.evidence.includes("   \r\n下一行"));
  assert.ok(!markdown(saved).includes("甲\t乙"));
  assert.ok(!markdown(saved, true).includes(privateText));
  await selectExcerpt(quoted);
  await click("建原文条款");
  const extracted = await current();
  assert.equal(indexProject(extracted).get("hits")!.m.clauses[3].values.text, "  甲\t乙   \r\n下一行");
  await click(/撤销/);
  await reader.evaluate(el => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["另一份记录"], "另一份.txt", { type: "text/plain" }));
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  });
  await click("加入对照窗");
  assert.equal(await paper.innerText(), "另一份记录");
  await click("添加对照资料");
  await label("资料名称").fill("临时摘抄");
  await label("资料正文").fill("待审\n  保留缩进");
  await click("加入对照窗");
  await click("编辑对照资料");
  await label("资料名称").fill("更新的摘抄");
  await click("保存资料");
  assert.equal((await current()).materials!.length, 3);
  await click("移除对照资料");
  await confirm();
  assert.equal((await current()).materials!.length, 2);
  await click(/撤销/);
  const final = await current();
  assert.equal(final.materials![2].title, "更新的摘抄");
  await load(final);
  assert.deepEqual(await current(), final);
  assert.match(await paper.innerText(), /观察稿/);
  console.log("通过 · 拖入、粘贴、文件、错误编码、跨标记选文、原始换行、恢复阅读位置、确认替换、撤销、工程往返及候选包隔离");
}

try {
  await readAndResize();
  await materials();
  await suggestions();
  await catalog();
  await authorWithoutTyping();
  await allTemplates();
  await nestedAndMobile();
  await capacity();
  assert.deepEqual(errors, []);
} catch (e) {
  console.log("页面错误", errors);
  await shot("authoring-error");
  throw e;
} finally {
  await browser.close();
}

async function capacity() {
  await page.setViewportSize({ width: 1440, height: 900 });
  const p = newProject();
  const excerpt = "大范围攻击，结束后记录站位。";
  p.materials = [{ id: "sample", title: "本地记录", text: excerpt }];
  const rest = fileLimit - Buffer.byteLength(JSON.stringify(p)) - 1;
  p.source = "文".repeat(Math.floor(rest / 3)) + "x".repeat(rest % 3);
  await load(p);
  await selectExcerpt(excerpt);
  await click("建原文条款");
  await page.getByRole("dialog", { name: "工程将超出 4 MiB" }).waitFor();
  await click("返回编辑");
  await btn("清除选文").waitFor();
  assert.ok(await btn(/撤销/).isDisabled());
  await click("粘贴原文");
  await dialog.locator("textarea").fill(excerpt);
  await click("插入原文");
  await click("返回编辑");
  assert.equal(await dialog.locator("textarea").inputValue(), excerpt);
  await btn("取消", dialog).click();
  const saved = await download(btn(/下载工程/));
  assert.equal(saved.byteLength, fileLimit - 1);
  assert.deepEqual(JSON.parse(saved.toString()), p);
  await click("移除对照资料");
  await confirm();
  assert.equal((await current()).materials?.length, 0);
  console.log("通过 · 工程接近 4 MiB 时保留原稿、粘贴框和选文，紧凑下载后可以继续缩减");
}

async function add(kind: Kind) {
  await click("添加条款");
  await dialog.locator(`[data-kind="${kind}"]`).click();
  await dialog.waitFor({ state: "hidden" });
}
async function authorWithoutTyping() {
  const p = newProject();
  const m = p.phases[0].mechanics[0];
  Object.assign(p, {
    name: "合成演习", short: "演习", duty: "test_01", source: "测试资料",
    materials: [{ id: "text", title: "模拟记录", text: "霸王\n观察笔记只在工程内。\n【碎心踢】每一轮准备时在场心出一座半径 4 米的塔。每轮咏唱结束后判定，间隔 2 秒。每轮 5、6、7 次。" }],
  });
  m.title = "碎心踢";
  await load(p);
  await paper.waitFor();
  await page.evaluate(() => {
    document.body.setAttribute("data-typing", "0");
    document.addEventListener("beforeinput", e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        document.body.setAttribute("data-typing", "1");
      }
    });
  });
  await add("object");
  await pick("触发时点选项", "op:moment");
  await pick("触发时点 · 频率", "每轮");
  await pick("触发时点 · 触发点", "准备时");
  await pick("生成位置选项", "word:场心");
  await pick("数量与对象选项", "op:circle");
  await pick("常用结果名", "word:本轮塔");
  await noOverflow();
  assert.equal(await body.innerText(), "每轮准备时，在场心生成 1 座半径 4 米的塔，记为「本轮塔」。");
  const tower = (await current()).phases[0].mechanics[0].clauses[0];
  await add("repeat");
  await pick("触发时点选项", "op:moment");
  await pick("触发时点 · 频率", "每轮");
  await click("增加判定间隔");
  await click("增加判定间隔");
  await click("加一轮");
  for (let i = 0; i < 4; i++) await click("增加第 1 轮次数");
  await click("加一轮");
  await click("增加第 2 轮次数");
  await click("加一轮");
  await click("增加第 3 轮次数");
  await click("加一轮");
  await click("删除本轮");
  assert.equal(await label("每轮次数").inputValue(), "5，6，7");
  await pick("每次判定时选项", "op:gather");
  await pick("每次判定时 · 区域", "ref:" + tower.id);
  await pick("常用结果名", "word:本击参与者");
  const result = await current();
  const hits = result.phases[0].mechanics[0].clauses[1];
  assert.deepEqual(hits.parameters!.action.items[0].args.area, { ref: tower.id });
  assert.equal(await body.innerText(), "每轮咏唱结束时首次判定，间隔 2 秒，各轮依次判定 5、6、7 次。每次判定时，选出此时在「本轮塔」内的全体玩家，记为「本击参与者」。");
  await noOverflow();
  await add("count");
  await pick("时序关系", "同时");
  await pick("关联事件", hits.id);
  await pick("事件限定选项", "word:的每次判定");
  await pick("名单来源", hits.id);
  await pick("发生范围选项", "word:本次判定");
  await click("增加人数");
  await pick("成立时选项", "op:share");
  await pick("成立时 · 参与者", "ref:" + hits.id);
  await pick("成立时 · 元素", "火属性");
  await pick("否则选项", "op:castDamage");
  await selectExcerpt("霸王");
  await click("取选文填入否则 · 来源");
  await confirm();
  await click("清除选文");
  await pick("否则 · 技能", "word:大冲击");
  await pick("否则 · 强度", "高额");
  await pick("否则 · 元素", "火属性");
  await click("减少一人");
  assert.match(await page.locator(".probe").innerText(), /不成立 · 霸王对全员发动 1 次「大冲击」/);
  await click("增加一人");
  assert.match(await page.locator(".probe").innerText(), /成立 · 由「本击参与者」分摊本次火属性魔法伤害/);
  assert.equal(await page.locator("body").getAttribute("data-typing"), "0");
  const built = await current();
  assert.deepEqual(check(built).filter(i => i.level === "阻塞"), []);
  assert.equal(built.phases[0].mechanics[0].clauses.length, 3);
  await click("导出");
  const zip = unzipSync(await download(btn("导出候选包")));
  assert.deepEqual(JSON.parse(strFromU8(zip["strategy.json"])), strategy(built));
  assert.ok(!strFromU8(zip["strategy.json"]).includes("观察笔记"));
  await page.reload();
  await paper.waitFor();
  assert.deepEqual(await current(), built);
  await pick("成立时 · 分配", "均分");
  assert.match(await body.innerText(), /均分本次火属性魔法伤害/);
  await click(/撤销/);
  assert.deepEqual(await current(), built);
  await click("成立时转成文字");
  await confirm();
  assert.equal(await page.locator("#field-yes").inputValue(), "由「本击参与者」分摊本次火属性魔法伤害");
  await click(/撤销/);
  assert.deepEqual(await current(), built);
  console.log("通过 · 空白机制只用选择、步进和取词生成塔、三轮逐击名单及分摊/空塔两支，验证人数试算、转成文字、重载和 ZIP");
}

async function nestedAndMobile() {
  await add("branch");
  await pick("触发时点选项", "word:判定时");
  await pick("判定条件选项", "op:actorTest");
  await pick("判定条件追加条件", "op:hasStatus");
  await pick("判定条件组合方式", "至少满足一项");
  await pick("成立时选项", "op:setHP");
  await pick("成立时追加动作", "op:warp");
  await pick("成立时组合方式", "结算后");
  await click("导出");
  assert.equal(await btn("导出候选包").isDisabled(), true);
  await click(/先修正/);
  await click(/阻塞.*状态.*尚未填写/);
  await page.locator("#field-condition-1-status:focus").waitFor();
  await pick("判定条件第 2 项 · 状态", "word:标记");
  assert.match(await body.innerText(), /至少满足一项（该玩家存活、该玩家持有「标记」）/);
  assert.match(await body.innerText(), /将全员的当前 HP 设为 1。该动作结算后，将该玩家传送至场心/);
  await click("上移判定条件第 2 项");
  assert.match(await body.innerText(), /至少满足一项（该玩家持有「标记」、该玩家存活）/);
  await click("移除判定条件第 2 项参数");
  await pick("判定条件 · 状态", "type");
  await label("判定条件 · 状态").fill("试验标记");
  await label("判定条件 · 状态").press("Enter");
  assert.match(await body.innerText(), /若该玩家持有「试验标记」，则/);
  await shot("composed");
  const all = await current();
  assert.deepEqual(new Set([...indexProject(all).values()].map(row => row.c.kind)), new Set(kinds));
  assert.deepEqual(check(all).filter(issue => issue.level === "阻塞"), []);
  await click("定位选中条款");
  await noOverflow();
  await click("浮动资料窗");
  for (const [width, height] of [[1180, 760], [1024, 640], [900, 700], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(w => innerWidth === w, width);
    if (width <= 1020) {
      await page.locator(".reader.docked").waitFor();
      await click("条件分支");
      await btn("关闭属性").waitFor();
      const el = (await page.locator(".inspector").boundingBox())!;
      const pane = (await reader.boundingBox())!;
      assert.ok(el.y >= pane.y + pane.height - 1);
      await click("放大资料字号");
      await selectExcerpt("霸王");
      await noOverflow();
      if (width === 390) await shot("mobile-reader");
      await click("清除选文");
      await click("最小化资料窗");
      assert.ok((await page.locator(".inspector").boundingBox())!.height > el.height);
      await click("资料对照");
      await click("关闭属性");
    }
    await noOverflow();
  }
  console.log("通过 · 复合条件、动作顺序、参数报错定位和修复、自定义词、五种尺寸带资料同步编辑");
}

async function suggestions() {
  const old = structuredClone(examples[2].project);
  for (const { c } of indexProject(old).values()) delete c.parameters;
  await load(old);
  await click("启用参数");
  await confirm();
  assert.deepEqual(await current(), examples[2].project);
  await click(/撤销/);
  assert.deepEqual(await current(), old);
  await click(/重做/);
  await label("搜索机制或条款").fill("碎心踢");
  await page.locator(".tree-leaf").first().click();
  await click("生成分摊塔");
  await selectExcerpt("每轮准备时霸王加 1 层增伤，每层提高 10% 伤害，同时在场心出一个半径 4 米的塔。");
  await click("提取参数");
  assert.equal(await dialog.locator(".proposal").count(), 2);
  await dialog.locator(".proposal").last().click();
  assert.match(await dialog.innerText(), /待补.*触发时点/);
  await shot("proposals");
  await btn("取消", dialog).click();
  assert.deepEqual(await current(), examples[2].project);
  await click("提取参数");
  await dialog.locator(".proposal").first().click();
  await click("插入参数条款");
  assert.equal(await body.innerText(), "每轮准备时，霸王获得 1 层「增伤」。");
  const added = await current();
  const inserted = indexProject(added).get("hits")!.m.clauses[2];
  assert.match(inserted.original!, /在场心出一个半径 4 米/);
  assert.equal(inserted.parameters!.amount.items[0].args.layers, "1");
  assert.match(inserted.evidence, /第 2 行/);
  await click("增加层数说明 · 层数");
  assert.match(await body.innerText(), /获得 2 层/);
  await click(/撤销/);
  await click(/撤销/);
  assert.deepEqual(await current(), examples[2].project);
  await click("生成分摊塔");
  await selectExcerpt("半径 4 米");
  await click("浏览数量与对象句式库");
  assert.match(await dialog.getByRole("region", { name: "当前选文" }).innerText(), /半径 4 米/);
  await page.keyboard.press("Escape");
  await click("增加数量与对象 · 半径");
  assert.match(await body.innerText(), /半径 5 米/);
  await click("取 4米填入数量与对象 · 半径");
  await confirm();
  assert.match(await body.innerText(), /半径 4 米/);
  await click("清除选文");
  const text = "每轮准备时霸王加 1 层增伤，每层提高 10% 伤害，同时在场心出一个半径 4 米的塔。";
  await selectExcerpt(text);
  await click("提取参数");
  assert.ok(await btn("插入参数条款").isDisabled());
  await click("全选");
  await click("清空选择");
  await dialog.locator(".proposal").last().click();
  await dialog.locator(".proposal").first().click();
  await shot("proposals-batch");
  await click("插入 2 条");
  const rows = indexProject(await current()).get("hits")!.m.clauses.slice(2, 4);
  assert.deepEqual(rows.map(c => c.kind), ["status", "object"]);
  assert.ok(rows[0].id !== rows[1].id);
  assert.ok(rows.every(c => c.original === text && c.evidence.includes("第 2 行")));
  assert.equal(rows[1].time.at, "");
  assert.ok(!rows[1].parameters?.at);
  await click(/撤销/);
  assert.deepEqual(await current(), examples[2].project);
  console.log("通过 · 旧示例逐项升级/撤销、提取预览、取消不写入、选文保留、按单位回填、逆序多选按原顺序插入和整批撤销");
}

async function catalog() {
  async function focus(duty: string, name: string) {
    await load(examples.find(e => e.project.duty === duty)!.project);
    await label("搜索机制或条款").fill(name);
    await page.locator(".tree-leaf").first().click();
    await click(name);
  }
  await focus("m10s", "横向");
  await click("浏览效果句式库");
  await label("查找句式").fill("扇形 距离");
  await btn("技能", dialog).click();
  assert.equal(await dialog.locator(".catalog-grid button").count(), 1);
  assert.match(await dialog.locator(".catalog-grid").innerText(), /最近的 1 人发动约 45°/);
  await page.keyboard.press("Escape");
  assert.ok(await btn(/撤销/).isDisabled());
  await click("浏览效果句式库");
  await shot("catalog");
  await btn(/^本工程/, dialog).click();
  await label("查找句式").fill("向下 扇形");
  assert.equal(await dialog.locator(".catalog-grid button").count(), 1);
  await shot("reuse");
  await label("查找句式").press("Enter");
  await page.locator("#field-action:focus").waitFor();
  assert.match(await body.innerText(), /最近的 4 人各发动约 45°/);
  await click("增加效果 · 开角");
  const edited = indexProject(await current());
  assert.equal(edited.get("flat")!.c.parameters!.action.items[0].args.angle, "46");
  assert.equal(edited.get("down")!.c.parameters!.action.items[0].args.angle, "45");
  await click(/撤销/);
  await click(/撤销/);
  assert.deepEqual(await current(), examples.find(e => e.project.duty === "m10s")!.project);
  await click("浏览效果句式库");
  await btn("空间", dialog).click();
  await dialog.locator(".catalog-grid").getByText("按基准、方向和距离传送").click();
  assert.equal(await label("效果 · 距离").inputValue(), "5");
  await click(/撤销/);
  await focus("dmu", "触碰传送");
  await pick("效果 · 基准", "word:场心");
  await click("减少效果 · 距离");
  assert.match(await body.innerText(), /从场心沿箭头方向量取 4 米的位置/);
  await focus("m11s", "落石点名");
  await label("触发时点 · 起始轮").fill("4");
  await page.getByText("结束轮不能早于起始轮。", { exact: true }).first().waitFor();
  await click("增加触发时点 · 结束轮");
  assert.match(await body.innerText(), /第 4 至 4 轮各轮点名时/);
  await click("添加条款");
  await dialog.locator('[data-kind="effect"]').click();
  await click("浏览效果句式库");
  await btn(/^本工程/, dialog).click();
  await label("查找句式").fill("碎心踢 分摊 本击参与者");
  await dialog.locator(".catalog-grid button").filter({ hasText: "由P2·05③的「本击参与者」分摊" }).click();
  assert.equal(await label("效果 · 参与者").inputValue(), "ref:hits");
  await click("浏览效果句式库");
  await page.setViewportSize({ width: 320, height: 640 });
  await btn("状态", dialog).click();
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  assert.ok(await dialog.locator(".catalog-grid").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await shot("catalog-mobile");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("通过 · 句式库类别和多词搜索、取消、键盘沿用、跨机制引用、独立修改/撤销、扇形、传送和轮次范围");
}

async function allTemplates() {
  await page.evaluate(() => {
    document.body.setAttribute("data-typing", "0");
    document.addEventListener("beforeinput", e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        document.body.setAttribute("data-typing", "1");
    });
  });
  const simple = async (kind: Kind) => {
    await add(kind);
    await pick("触发时点选项", "word:咏唱结束时");
  };
  await simple("effect");
  await pick("触发条件选项", "op:hasStatus");
  await pick("触发条件 · 状态", "word:增伤");
  await pick("效果选项", "op:damage");
  await pick("效果 · 元素", "冰属性");
  await pick("效果 · 类型", "物理");
  await pick("效果参数类型", "op:share");
  assert.match(await body.innerText(), /分摊本次冰属性物理伤害/);
  await click(/撤销/);
  assert.match(await body.innerText(), /各造成 1 次冰属性物理伤害/);
  await simple("select");
  await pick("候选集合选项", "op:purpose");
  await pick("候选集合 · 职业类别", "非防护");
  await pick("选取规则与数量选项", "op:distanceOrder");
  await click("增加选取规则与数量 · 人数");
  await pick("分组、并列与缺额选项", "op:grouping");
  await pick("常用结果名", "word:本轮目标");
  assert.match(await body.innerText(), /从非防护玩家中选出距首领最近的 2 人/);
  await simple("record");
  await pick("记录对象选项", "word:每名玩家");
  await pick("保存的值选项", "word:当前位置");
  await pick("常用结果名", "word:记录位置");
  await pick("结果类型", "位置");
  const saved = (await current()).phases[0].mechanics[0].clauses;
  const record = saved.find(c => c.kind === "record")!;
  const action = saved.find(c => c.kind === "effect")!;
  await simple("area");
  await pick("原点选项", "word:场心");
  await pick("范围形状", "扇形");
  await pick("朝向选项", "word:正北");
  await selectExcerpt("半径 4 米");
  await click("取 4米填入半径");
  await click("清除选文");
  await click("增加完整开角");
  await pick("范围内的效果选项", "op:share");
  await simple("contact");
  await pick("对象选项", "word:玩家");
  await pick("区域或对象选项", "word:该传送区");
  await pick("效果选项", "op:warp");
  await simple("input");
  await pick("行动者选项", "word:持有者");
  await pick("方向、来源或限制选项", "op:actorTest");
  await pick("方向、来源或限制 · 情况", "word:未处于滑行中");
  await pick("效果选项", "op:push");
  await pick("效果 · 动作", "滑行");
  await simple("status");
  await pick("持有者选项", "word:首领");
  await pick("层数说明选项", "op:layers");
  await pick("状态名选项", "word:增伤");
  await pick("持续时间或终点选项", "op:duration");
  await pick("属性或触发效果选项", "op:modify");
  await simple("vision");
  await pick("观察者选项", "word:全员");
  await pick("信号选项", "op:marker");
  await pick("可见性", "限制可见距离");
  await pick("距离或例外选项", "op:viewing");
  await simple("read");
  await pick("引用条款", record.id);
  await pick("发生范围选项", "word:本次");
  await pick("读取内容选项", "op:readProperty");
  await pick("效果选项", "op:warp");
  await pick("效果 · 终点", "ref:" + record.id);
  await simple("reuse");
  await pick("引用条款", action.id);
  await pick("本次参数变更选项", "op:replaceTimes");
  await click("增加本次参数变更 · 次数");
  await add("see");
  await pick("引用条款", action.id);
  await pick("发生范围选项", "word:本次");
  await selectExcerpt("每一轮准备时在场心出一座半径 4 米的塔。");
  await click("建原文条款");
  assert.equal(await page.locator("body").getAttribute("data-typing"), "0");
  const written = await current();
  assert.deepEqual(check(written).filter(i => i.level === "阻塞"), []);
  assert.equal(indexProject(written).size, 15);
  await noOverflow();
  console.log("通过 · 逐项操作其余句型，验证选人、记录、范围、接触、输入、状态、视野、读取、复用、同一事件及原文");
}
