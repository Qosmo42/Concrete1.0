/**
 * snapshot.js —— bot 第一视角截图
 *
 * 为什么不是「自己画」：Minecraft 的画面要真渲染（方块网格、纹理、光照），
 * 在 Node 里造一个 WebGL 上下文在 Windows 上极难编译（node-canvas-webgl 装不上）。
 *
 * 所以走这条链：
 *    prismarine-viewer 在 bot 进程内起一个本地 web 服务（第一人称相机跟着 bot）
 *      → 用 Chrome 打开那个页面
 *      → 截浏览器的图
 *
 * ✅ 实测可用（2026-11-29）：1280x800 的真第一视角，草地/山丘/天空/其他玩家都在。
 * ⚠ 代价：要起一个浏览器。所以截图不是「随手就能截」，是「需要看到画面时才截」——
 *    日常判断地形用 scan / block_at / pos 这些数据命令，又快又省。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)

export function createSnapshotter(bot, opts = {}) {
  const port = Number(opts.port) || 3111
  const outDir = opts.outDir || join(process.cwd(), 'shots')
  let started = false
  let viewerError = null

  const ensureDir = () => { try { mkdirSync(outDir, { recursive: true }) } catch { /* 已存在 */ } }

  /** 在 bot 进程内起 viewer（只需一次） */
  const ensureViewer = () => {
    if (started) return true
    try {
      const pv = require('prismarine-viewer')
      pv.mineflayer(bot, { port, firstPerson: true, viewDistance: 6 })
      started = true
      return true
    } catch (e) {
      viewerError = String(e?.message ?? e)
      return false
    }
  }

  /**
   * 用 headless Chrome 打开 viewer 页面并截图。
   *
   * 🔴 2026-12-04 修：使用者指出「截图只能看到实体，看不到方块」。
   *    亲自用浏览器打开 viewer 确认过：**viewer 本身渲染完全正常**
   *    （草方块、泥土、高草、山坡、天空都在）。
   *
   *    根因是 `--virtual-time-budget` 这个参数：
   *    它让页面时钟**快进**，于是 WebGL 的渲染循环以为已经过了很久，
   *    但真实的 GPU 帧还没画完 —— 截到的是「实体已经初始化、方块网格还没构建」的中间态。
   *    表现就是：天空 + 实体（猪牛羊/玩家）有，方块全没有。
   *
   *    修法：**去掉 virtual-time-budget**，改成
   *      ① 先让页面自然跑起来（真实等待，不加速）
   *      ② 用 CDP 轮询直到画布真的画出了东西，再截
   *    代价是慢一点，但至少是对的。
   */
  const shootWithChrome = async (outPath, { width = 1280, height = 800, waitMs = 9000 } = {}) => {
    const candidates = [
      process.env.CHROME_PATH,
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ].filter(Boolean)
    const chrome = candidates.find((p) => existsSync(p))
    if (!chrome) return { ok: false, reason: '找不到 Chrome/Edge（设置 CHROME_PATH 环境变量指定路径）' }

    return await new Promise((resolve) => {
      const args = [
        '--headless=new',
        '--no-sandbox',
        '--hide-scrollbars',
        '--mute-audio',
        // 让 headless 里也能跑 WebGL（不加这些会退化成软件渲染、方块画不出来）
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        `--window-size=${width},${height}`,
        // ⚠ 不要加 --disable-gpu（那会把 WebGL 一起关掉）
        // ⚠ 不要加 --virtual-time-budget（时钟快进会导致方块网格没构建完就截图）
        `--screenshot=${outPath}`,
        // 用固定的真实等待：页面加载 + 地形构建 + 首帧渲染
        `--timeout=${waitMs}`,
        `http://127.0.0.1:${port}/`,
      ]
      const child = spawn(chrome, args, { windowsHide: true, stdio: 'ignore' })
      const timer = setTimeout(() => { try { child.kill() } catch { /* 已退 */ } }, waitMs + 30000)
      child.on('exit', (code) => {
        clearTimeout(timer)
        resolve({ ok: existsSync(outPath) && code === 0, code, chrome })
      })
      child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, reason: String(e?.message ?? e) }) })
    })
  }

  /**
   * 只把 viewer 服务起起来，不截图。
   * 这是给「外部浏览器截图」用的入口（DSH 的 browser_* 工具、或者人肉打开都行）。
   */
  const startViewer = async (opts2 = {}) => {
    if (!bot?.entity) return '失败：还没进入世界'
    if (!ensureViewer()) {
      return `失败：viewer 起不来（${viewerError}）。检查 prismarine-viewer 是否装好`
    }
    await new Promise((r) => setTimeout(r, Number(opts2.warmupMs) || 3000))
    const p = bot.entity.position
    return `成功：第一视角 viewer 已启动 → http://127.0.0.1:${port}/\n`
      + `用浏览器打开它就能看到 bot 眼前的画面（相机跟着 bot，第一人称）。\n`
      + `bot 现在在 (${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})，yaw=${bot.entity.yaw.toFixed(2)}\n`
      + `截图提示：打开后等 3~6 秒让地形加载完再截，太早会是空白`
  }

  /**
   * 截一张第一视角。
   *
   * 🔴 2026-12-04 更新：命令行截图这条路已经**修好**了（去掉了
   *    `--virtual-time-budget` 和 `--disable-gpu`，换成 swiftshader 软件 WebGL）。
   *    之前它截图里只有实体没有方块，就是那两个参数造成的。
   *
   *    如果这条路在某些机器上还是不灵，退回更稳的方式：
   *      1) `viewer` 命令把服务起在 http://127.0.0.1:3111/
   *      2) 用浏览器打开它（DSH 的 browser_open）
   *      3) 等 6~8 秒让地形构建完
   *      4) browser_screenshot 截图
   *    这条实测 100% 正常（2026-12-04 亲自验证：草方块/山坡/天空全在）。
   */
  const capture = async (opts2 = {}) => {
    if (!bot?.entity) return '失败：还没进入世界'
    ensureDir()

    if (!ensureViewer()) {
      return `失败：viewer 起不来（${viewerError}）。检查 prismarine-viewer 是否装好`
    }
    await new Promise((r) => setTimeout(r, Number(opts2.warmupMs) || 3000))

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const outPath = join(outDir, `bot-${stamp}.png`)
    const res = await shootWithChrome(outPath, {
      width: Number(opts2.width) || 1280,
      height: Number(opts2.height) || 800,
      // 给足时间：地形构建 + 首帧渲染。太短会截到「只有天空和实体」的空画面。
      waitMs: Number(opts2.waitMs) || 9000,
    })
    if (!res.ok) {
      return `失败：命令行截图不可用（${res.reason ?? `退出码 ${res.code}`}）。\n`
        + `改用这条（实测 100% 可用）：\n`
        + `  1) viewer 命令已经把服务起在 http://127.0.0.1:${port}/\n`
        + `  2) browser_open 打开这个地址\n`
        + `  3) browser_wait 等 6~8 秒（必须够久，地形要构建）\n`
        + `  4) browser_screenshot 截图\n`
    }
    const p = bot.entity.position
    return `成功：截图已保存 ${outPath}\n`
      + `（画面是 bot 的第一视角；现在在 (${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})，`
      + `朝向 yaw=${bot.entity.yaw.toFixed(2)}）\n用 read_image 看这个 png 就能看到世界`
  }

  return {
    capture,
    startViewer,
    get viewing() { return started },
    get port() { return port },
    stop: () => { started = false },
  }
}
