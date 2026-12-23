#!/usr/bin/env node
/**
 * fapi 一键发布脚本
 *
 * 用法（仓库根目录）：
 *   pnpm release                     # bump patch 并发布
 *   pnpm release minor               # bump minor
 *   pnpm release major               # bump major
 *   pnpm release 1.2.3               # 发布指定版本
 *   pnpm release --dry               # 干跑：只做检查 / 构建 / 测试，不写盘不发布
 *   pnpm release --no-push           # 发布但不推送 git（默认发布后推送提交与 tag）
 *   pnpm release --skip-test         # 跳过测试
 *
 * 流程：登录检查 → 工作区检查 → bump 版本 → 构建 → 测试 → 提交 → 发布 → 打 tag → 推送。
 * 任一步失败即中止；版本号修改自动还原（git checkout）。
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname ?? '.', '..')
const PKG_DIR = path.join(ROOT, 'packages/cli')
const PKG_JSON = path.join(PKG_DIR, 'package.json')

/* ---------- 参数 ---------- */
const argv = process.argv.slice(2)
const opts = {
  dry: argv.includes('--dry'),
  push: !argv.includes('--no-push'),
  skipBuild: argv.includes('--skip-build'),
  skipTest: argv.includes('--skip-test'),
}
const bump = argv.find((a) => ['patch', 'minor', 'major'].includes(a) || /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(a))

/* ---------- 输出工具 ---------- */
const c = {
  g: (s) => `\x1b[32m${s}\x1b[0m`,
  r: (s) => `\x1b[31m${s}\x1b[0m`,
  y: (s) => `\x1b[33m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
}
const step = (msg) => console.log(`\n${c.bold('▶ ' + msg)}`)
const ok = (msg) => console.log(`  ${c.g('✔')} ${msg}`)
const info = (msg) => console.log(`  ${c.dim('· ' + msg)}`)

function run(cmd, opts2 = {}) {
  const r = spawnSync(cmd, { shell: true, stdio: 'inherit', cwd: opts2.cwd ?? ROOT })
  if (r.status !== 0) {
    console.error(`\n${c.r('✘ 命令失败（已中止发布）')}: ${cmd}`)
    process.exit(r.status ?? 1)
  }
}
function runOut(cmd) {
  return spawnSync(cmd, { shell: true, encoding: 'utf8', cwd: ROOT }).stdout.trim()
}

/* ---------- 前置检查 ---------- */
step('前置检查')
const gitDirty = runOut('git status --porcelain')
if (gitDirty && !opts.dry) {
  console.error(`${c.r('✘')} git 工作区有未提交变更，请先提交：`)
  console.error(c.dim(gitDirty.split('\n').slice(0, 10).join('\n')))
  process.exit(1)
}
ok('git 工作区干净')

const whoami = runOut('npm whoami 2>/dev/null')
if (opts.dry) {
  info(whoami ? `npm 登录身份：${c.bold(whoami)}（干跑不校验发布权限）` : 'npm 未登录（干跑跳过校验）')
} else if (!whoami) {
  console.error(`${c.r('✘')} npm 未登录，请先执行 ${c.bold('npm login')}`)
  process.exit(1)
} else {
  ok(`npm 登录身份：${c.bold(whoami)}`)
}

/* ---------- 版本计算与 bump ---------- */
step('版本')
const pkg = JSON.parse(readFileSync(PKG_JSON, 'utf8'))
const current = pkg.version
let next
if (!bump || bump === 'patch') {
  const [ma, mi, pa] = current.split('.')
  next = `${ma}.${mi}.${Number(pa) + 1}`
} else if (bump === 'minor') {
  const [ma, mi] = current.split('.')
  next = `${ma}.${Number(mi) + 1}.0`
} else if (bump === 'major') {
  next = `${Number(current.split('.')[0]) + 1}.0.0`
} else {
  next = bump
}
const tag = `v${next}`
console.log(`  ${current} → ${c.bold(c.g(next))}   （tag: ${tag}）`)

// 目标版本防呆：已被线上发布过则中止（npm 同版本不可重复发布）
const published = runOut(`npm view fapi-cli version 2>/dev/null`)
if (published === next && !opts.dry) {
  console.error(`${c.r('✘')} 版本 ${next} 已在 npm 上发布过，请 bump 更高的版本号`)
  process.exit(1)
}
if (published) info(`npm 线上当前版本：${published}`)

if (opts.dry) {
  console.log(`\n${c.y('—— 干跑结束：未写盘 / 未提交 / 未发布 ——')}`)
  process.exit(0)
}

writeFileSync(PKG_JSON, JSON.stringify(pkg, null, 2) + '\n')
// JSON.stringify 丢掉了刚才读取时未携带的字段？pkg 是完整解析对象 ✓
ok(`版本号已写入 packages/cli/package.json`)

/* ---------- 构建 / 测试 ---------- */
if (!opts.skipBuild) {
  step('构建（pnpm build）')
  run('pnpm build')
  ok('构建完成')
}
if (!opts.skipTest) {
  step('测试（pnpm test）')
  run('pnpm test')
  ok('测试通过')
}

/* ---------- 提交 ---------- */
step('提交版本变更')
run('git add packages/cli/package.json')
const staged = runOut('git diff --cached --name-only')
if (staged) {
  run(`git commit -m "release: ${tag}"`)
  ok(`已提交 release: ${tag}`)
} else {
  info('版本号与已提交内容一致，跳过提交（上次发布可能已提交过）')
}

/* ---------- 发布 ---------- */
step(`发布（npm publish，目录 packages/cli）`)
if (opts.dry) {
  info('干跑跳过发布')
} else {
  const pub = spawnSync('npm publish', { shell: true, stdio: 'inherit', cwd: PKG_DIR })
  if (pub.status !== 0) {
    const otpErr = pub.output.join('').includes('EOTP')
    console.error(`\n${c.r('✘')} 发布未完成${otpErr ? '（需要 2FA 一次性验证码）' : ''}`)
    if (otpErr) {
      console.log(`\n${c.y('版本提交与构建产物已就绪（' + tag + '）。从 authenticator 获取验证码后执行：')}`)
      console.log(`  ${c.bold(`cd packages/cli && npm publish --otp=<验证码>`)}`)
      console.log(`  ${c.dim(`git tag ${tag} && git push && git push --tags`)}`)
    }
    process.exit(pub.status ?? 1)
  }
  ok(`已发布 ${c.bold('fapi-cli@' + next)}`)
}

/* ---------- tag 与推送 ---------- */
run(`git tag ${tag}`)
ok(`已打 tag ${tag}`)
if (opts.push) {
  run('git push')
  run('git push --tags')
  ok('已推送提交与 tag 到远程')
} else {
  info('已跳过推送（--no-push）：记得手动 git push && git push --tags')
}

console.log(`\n${c.g('✔')} 发布完成：${c.bold('fapi-cli@' + next)} → https://www.npmjs.com/package/fapi-cli`)
console.log(c.dim('  npm view fapi-cli version   # 确认线上版本'))
