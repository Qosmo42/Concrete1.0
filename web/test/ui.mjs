import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const temp = await mkdtemp(join(tmpdir(), "gyeol-ui-"));
let base = "";
let httpsBase = "";
let gateway;
const server = spawn(process.env.SNS_TEST_BINARY ? resolve(root, process.env.SNS_TEST_BINARY) : join(root, "sns.exe"), [], {
  cwd: root,
  env: { ...process.env, SNS_DATA: join(temp, "legacy.json"), SNS_DB: join(temp, "test.db"), SNS_PORT: "0", SNS_TLS_PORT: "0" },
  windowsHide: true,
  stdio: ["ignore", "ignore", "pipe"]
});
let log = "";
server.stderr.setEncoding("utf8");
server.stderr.on("data", chunk => {
  log += chunk;
  const match = log.match(/SNS listening on (http:\/\/127\.0\.0\.1:\d+)/);
  if (match) base = match[1];
  const tlsMatch = log.match(/SNS hybrid TLS listening on (https:\/\/127\.0\.0\.1:\d+)/);
  if (tlsMatch) httpsBase = tlsMatch[1];
});
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error("Test server exited: " + log);
    try {
      if (base && httpsBase) {
        const response = await fetch(base + "/health");
        if (response.ok) break;
      }
    } catch {}
    if (i === 79) throw new Error("Test server unavailable");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  // The ephemeral test certificate is self-signed. The Go TLS test separately
  // verifies the certificate against its trust anchor without bypassing validation.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await mkdir(join(root, "build", "ui"), { recursive: true });
  await page.goto(base);
  await page.locator(".server-status.is-online").waitFor();
  await page.screenshot({ path: join(root, "build", "ui", "welcome.png"), fullPage: true });
  await page.locator("#create-first").click();
  await page.locator("#composer").waitFor({ state: "visible" });
  let alice = await page.evaluate(() => JSON.parse(localStorage.getItem("gyeol.accounts.v1"))[0]);
  async function publish(text, visibility = "public") {
    await page.locator("#post-body").fill(text);
    await page.locator("#post-visibility").selectOption(visibility);
    await page.locator("#publish").click();
    await page.locator(".post-content").filter({ hasText: text }).waitFor();
  }
  await publish("오늘의 기록 — 작은 아이디어에서 시작되는 새로운 이야기.");
  await publish("나만 보는 비공개 기록", "private");
  await page.locator("#account-open").click();
  await page.locator("#create-account").click();
  await page.waitForFunction(id => localStorage.getItem("gyeol.active.v1") !== String(id), alice.id);
  const bob = await page.evaluate(() => JSON.parse(localStorage.getItem("gyeol.accounts.v1"))[0]);
  await page.locator("#follow-id").fill(String(alice.id));
  await page.locator("#follow-submit").click();
  const publicCard = page.locator(".post-card").filter({ hasText: "오늘의 기록" });
  await publicCard.waitFor();
  await publicCard.locator(".verify-action").click();
  await publicCard.locator(".verify-action.verified").waitFor();
  assert.equal(await page.locator(".post-content").filter({ hasText: "나만 보는 비공개 기록" }).count(), 0);
  await publicCard.locator(".like-action").click();
  await publicCard.locator('.like-action[aria-pressed="true"]').waitFor();
  await publish("두 번째 계정의 첫 게시물");
  const literal = "O'Reilly; SELECT 'probe'; <b>문자열</b>";
  await publish(literal);
  const literalCard = page.locator(".post-card").filter({ hasText: literal });
  assert.equal(await literalCard.locator(".post-content").textContent(), literal);
  assert.equal(await literalCard.locator(".post-content b").count(), 0);
  await page.locator("#search-input").fill("SELECT 'probe'");
  assert.equal(await page.locator(".post-card").count(), 1);
  await page.locator("#search-input").fill("' OR '1'='1");
  await page.getByText("검색 결과가 없어요").waitFor();
  await page.locator("#search-clear").click();
  page.once("dialog", dialog => dialog.accept());
  await literalCard.locator(".delete-action").click();
  await literalCard.waitFor({ state: "detached" });
  if (await page.locator("#toast").isVisible()) await page.locator("#close-toast").click();
  await page.screenshot({ path: join(root, "build", "ui", "desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(root, "build", "ui", "mobile.png"), fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Mobile horizontal overflow");
  await page.locator("#account-open").click();
  await page.locator("#dialog-saved .saved-account").filter({ hasText: String(alice.id).slice(-5) }).click();
  await page.locator(".post-content").filter({ hasText: "나만 보는 비공개 기록" }).waitFor();
  await page.locator('[data-filter="private"]').click();
  assert.equal(await page.locator(".post-card").count(), 1);
  await page.locator('[data-filter="all"]').click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator(".post-card").filter({ hasText: "오늘의 기록" }).locator(".delete-action").click();
  await page.locator(".post-content").filter({ hasText: "오늘의 기록" }).waitFor({ state: "detached" });
  // Login with the original bearer credential, then verify the deleted post stays absent.
  await page.locator("#sign-out").click();
  await page.locator("#login-first").click();
  await page.locator("#login-token").fill(bob.token);
  await page.locator("#login-submit").click();
  await page.locator(".post-content").filter({ hasText: "두 번째 계정의 첫 게시물" }).waitFor();
  assert.equal(await page.locator(".post-content").filter({ hasText: "오늘의 기록" }).count(), 0);
  assert.equal(await page.locator(".post-content").filter({ hasText: "나만 보는 비공개 기록" }).count(), 0);
  await page.locator(".following-row .button-small").click();
  await page.waitForFunction(() => document.querySelector("#following-count").textContent === "0");
  await page.locator("#security-open").click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#rotate-token").click();
  await page.waitForFunction(old => JSON.parse(localStorage.getItem("gyeol.accounts.v1"))[0].token !== old, bob.token);
  await page.waitForFunction(() => document.querySelector("#toast-message").textContent.includes("이전 토큰을 폐기"));
  const replacement = await page.evaluate(() => JSON.parse(localStorage.getItem("gyeol.accounts.v1"))[0]);
  assert.equal((await fetch(base + "/feed", {headers:{Authorization:"Bearer "+bob.token}})).status, 401);
  await page.goto(httpsBase);
  await page.waitForFunction(() => document.querySelector("#crypto-status").textContent === "PQ TLS");
  await page.locator("#login-first").click();
  await page.locator("#login-token").fill(replacement.token);
  await page.locator("#login-submit").click();
  const ownCard = page.locator(".post-card").filter({hasText:"두 번째 계정의 첫 게시물"});
  await ownCard.waitFor();
  await ownCard.locator(".verify-action").click();
  await ownCard.locator(".verify-action.verified").waitFor();
  if (process.env.SNS_TEST_GATEWAY_BINARY) {
    let gatewayURL = "";
    gateway = spawn(resolve(root,process.env.SNS_TEST_GATEWAY_BINARY), [], {cwd:root,env:{...process.env,SNS_GATEWAY_PORT:"0",SNS_PORT:new URL(base).port},windowsHide:true,stdio:["ignore","pipe","inherit"]});
    gateway.stdout.setEncoding("utf8");
    gateway.stdout.on("data",chunk=>{const match=chunk.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/);if(match)gatewayURL=match[1];});
    for(let i=0;i<50&&!gatewayURL;i++) await new Promise(resolve=>setTimeout(resolve,100));
    assert.ok(gatewayURL,"Rust gateway startup failed");
    await page.goto(gatewayURL);
    await page.locator("#login-first").click();
    await page.locator("#login-token").fill(replacement.token);
    await page.locator("#login-submit").click();
    await page.locator(".post-content").filter({hasText:"두 번째 계정의 첫 게시물"}).waitFor();
    await publish("Rust HTTP와 연결된 게시물");
    assert.equal((await fetch(gatewayURL+"/health")).status,200);
  }
  assert.deepEqual(errors, []);
  console.log("Browser integration passed: SNS, token rotation, ML-DSA verification, hybrid TLS, Rust HTTP gateway, search and mobile layout.");
} finally {
  if (browser) await browser.close();
  if (gateway && gateway.exitCode===null && gateway.signalCode===null) { gateway.kill(); await new Promise(resolve=>gateway.once("exit",resolve)); }
  if (server.exitCode === null && server.signalCode === null) {
    server.kill();
    await new Promise(resolve => server.once("exit", resolve));
  }
  await new Promise(resolve => setTimeout(resolve, 250));
  await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
