/**
 * setup.js —— 「一键安装」的全部逻辑
 *
 * 🔴 为什么要有这个模块：
 *    新电脑上装完插件，还要手动做四件事才能玩 ——
 *      ① 下载对应版本的 Fabric 服务端
 *      ② 装 bot 的依赖（mineflayer 那一堆，约 840MB）
 *      ③ 配好 ops.json（不给 op 的话 /tp /time 全被静默拒绝）
 *      ④ 写 server.properties（端口/难度/模式/存档名）
 *    这四步任何一步错，表现出来都是「连不上」或「命令没反应」，很难查。
 *    所以做成一键：设置页勾一下，这里按顺序做完，进度写回 setupStatus。
 *
 * ⚠ 设置页本身**不能**执行后端代码（form API 只能读写配置项），
 *   所以是「改开关 → 后端发现开关为 true → 执行 → 改回 false」这个模式。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** Fabric / Minecraft 版本 —— 和服务端镜像保持一致 */
export const MC_VERSION = '1.21.1'
export const FABRIC_LOADER = '0.16.10'      // Fabric Loader
export const FABRIC_INSTALLER = '1.0.1'     // fabric-installer jar 版本

const MAVEN = 'https://maven.fabricmc.net'

/** 带超时的 fetch，返回 Buffer */
async function fetchBuf(url, { timeoutMs = 120000, onProgress } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} ← ${url}`)
  const total = Number(res.headers.get('content-length') ?? 0)
  if (!onProgress || !res.body) return Buffer.from(await res.arrayBuffer())

  const chunks = []
  let got = 0
  for await (const chunk of res.body) {
    chunks.push(chunk)
    got += chunk.length
    onProgress(got, total)
  }
  return Buffer.concat(chunks)
}

/** 下到临时文件再改名，避免下到一半中断留下坏文件 */
async function downloadTo(url, dest, { onProgress } = {}) {
  const buf = await fetchBuf(url, {
    onProgress: onProgress
      ? (got, total) => onProgress(total ? got / total : null, got, total)
      : undefined,
  })
  const tmp = dest + '.part'
  writeFileSync(tmp, buf)
  renameSync(tmp, dest)
  return buf.length
}

/**
 * 找 Java 21+。
 * 顺序：配置里指定的 → PATH 里的 java → 常见安装位置。
 * @returns {Promise<{ok:boolean, path?:string, version?:string, reason?:string}>}
 */
export async function findJava(hint) {
  const probe = (cmd) => new Promise((resolve) => {
    let out = ''
    let err = ''
    let child
    try {
      child = spawn(cmd, ['-version'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch { resolve(null); return }
    child.stdout?.on('data', (d) => { out += String(d) })
    child.stderr?.on('data', (d) => { err += String(d) })
    child.on('error', () => resolve(null))
    child.on('exit', (code) => {
      if (code !== 0) return resolve(null)
      // java -version 的输出在 stderr：openjdk version "21.0.12" 2024-xx-xx
      const text = err + out
      const m = text.match(/version "(\d+)(?:\.(\d+))?/)
      if (!m) return resolve(null)
      const major = Number(m[1]) >= 9 ? Number(m[1]) : Number(m[2] || 0)
      resolve({ path: cmd, major, version: text.split('\n')[0].trim() })
    })
  })

  const candidates = []
  if (hint) candidates.push(hint)
  candidates.push('java')

  // Windows 常见位置：扫 Tools / Program Files 下的 jdk-*
  if (process.platform === 'win32') {
    const roots = [
      join(process.env.USERPROFILE || '', 'Tools'),
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Microsoft',
    ].filter(Boolean)
    for (const root of roots) {
      try {
        const names = await readdir(root)
        for (const n of names) {
          if (!/jdk|jre|java/i.test(n)) continue
          const exe = join(root, n, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
          if (existsSync(exe)) candidates.push(exe)
        }
      } catch { /* 目录不存在，跳过 */ }
    }
  }

  for (const c of candidates) {
    const r = await probe(c)
    if (r && r.major >= 21) return { ok: true, path: c, version: r.version, major: r.major }
  }
  // 有 java 但版本不够：把版本报出来，方便提示
  for (const c of candidates) {
    const r = await probe(c)
    if (r) return { ok: false, reason: `找到的 Java 是 ${r.major}（需要 21+）：${r.path}`, path: r.path, major: r.major }
  }
  return { ok: false, reason: '这台机器上没找到 Java。装一个 JDK 21（https://adoptium.net/），再回来点一次一键安装。' }
}

/**
 * 装 Fabric 服务端。
 *
 * 🔴 2026-12-05 实测后的结论 —— 别走弯路：
 *    · `meta.fabricmc.net/.../server/json` 返回的是**运行时的 classpath**，
 *      里面没有「服务端 jar 下载地址」（只有 asm 之类的库），不能直接下。
 *    · `.../server/download` 和 `.../server/jar` 都是 **404**。
 *    正路只有一条：**fabric-installer**，它自带「下载 Minecraft 服务端并打好补丁」的能力。
 *
 * 做法：
 *   ① 下 fabric-installer-<ver>.jar（约 0.19MB，地址已实测 200）
 *   ② 跑 `java -jar installer.jar server -dir <目标> -mcversion <mc> -loader <loader> -downloadMinecraft`
 *      —— installer 会自己下载 Mojang 的服务端并生成 fabric-server-launch.jar
 *   ③ 补 eula.txt / server.properties
 */
export async function installFabricServer(dir, opts, onStatus) {
  const mc = opts.mcVersion || MC_VERSION
  const loader = opts.loader || FABRIC_LOADER
  const installerVer = opts.installer || FABRIC_INSTALLER
  const javaPath = opts.javaPath || 'java'

  mkdirSync(dir, { recursive: true })

  const jarPath = join(dir, 'fabric-server-launch.jar')
  if (existsSync(jarPath)) {
    onStatus('服务端 jar 已存在，跳过安装')
  } else {
    // ① 下 installer
    const installerPath = join(dir, `fabric-installer-${installerVer}.jar`)
    if (!existsSync(installerPath)) {
      const url = `${MAVEN}/net/fabricmc/fabric-installer/${installerVer}/fabric-installer-${installerVer}.jar`
      onStatus(`正在下载 Fabric 安装器（${installerVer}）…`)
      await downloadTo(url, installerPath, {
        onProgress: (ratio) => {
          if (ratio !== null) onStatus(`正在下载安装器… ${Math.round(ratio * 100)}%`)
        },
      })
    }

    // ② 跑 installer（它会自己下 Mojang 服务端，可能要几分钟）
    onStatus(`正在安装 Fabric 服务端（Minecraft ${mc} / loader ${loader}），这一步要下载原版服务端，会比较慢…`)
    const args = [
      '-jar', installerPath,
      'server',
      '-dir', dir,
      '-mcversion', mc,
      '-loader', loader,
      '-downloadMinecraft',
    ]
    const code = await new Promise((resolve) => {
      let child
      try {
        child = spawn(javaPath, args, { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      } catch { resolve(-1); return }
      let last = 0
      const pipe = (s) => s?.on('data', (d) => {
        const now = Date.now()
        if (now - last < 1500) return
        last = now
        const line = String(d).trim().split(/\r?\n/).pop()
        if (line) onStatus('安装服务端：' + line.slice(0, 90))
      })
      pipe(child.stdout); pipe(child.stderr)
      child.on('error', () => resolve(-1))
      child.on('exit', (c) => resolve(c ?? -1))
    })
    if (code !== 0) {
      throw new Error(`Fabric installer 失败（退出码 ${code}）。常见原因：Java 版本不够（要 21+）、`
        + `或者网络下不了 Mojang 的服务端。手动跑一次看报错：\n`
        + `  ${javaPath} ${args.join(' ')}`)
    }
    if (!existsSync(jarPath)) {
      throw new Error(`安装器跑完了，但 ${dir} 里没有 fabric-server-launch.jar。看目录里生成了什么文件`)
    }
    // 装完可以删掉 installer，省空间
    try { if (existsSync(installerPath)) unlinkSync(installerPath) } catch { /* 删不掉就留着 */ }
  }

  // ③ eula
  const eula = join(dir, 'eula.txt')
  if (!existsSync(eula)) writeFileSync(eula, '# 同意 Minecraft EULA\n# https://aka.ms/MinecraftEULA\neula=true\n', 'utf8')

  // ④ server.properties
  const propsPath = join(dir, 'server.properties')
  const props = existsSync(propsPath) ? readFileSync(propsPath, 'utf8') : ''
  const setProp = (text, key, value) => {
    const re = new RegExp(`^${key}=.*$`, 'm')
    const line = `${key}=${value}`
    return re.test(text) ? text.replace(re, line) : (text ? text.replace(/\n*$/, '\n') : '') + line + '\n'
  }
  let p = props
  p = setProp(p, 'level-name', opts.worldName || 'tide')
  p = setProp(p, 'difficulty', opts.difficulty || 'normal')
  p = setProp(p, 'gamemode', opts.gamemode || 'survival')
  p = setProp(p, 'server-port', String(opts.mcPort || 25565))
  p = setProp(p, 'online-mode', opts.onlineMode ? 'true' : 'false')
  p = setProp(p, 'enable-command-block', 'true')
  p = setProp(p, 'spawn-protection', '0')
  if (opts.levelSeed) p = setProp(p, 'level-seed', opts.levelSeed)
  writeFileSync(propsPath, p, 'utf8')

  return { ok: true, jarPath, dir }
}

/**
 * 离线 UUID（和 Minecraft 服务端算 offline UUID 的算法一致）：
 *   md5("OfflinePlayer:<name>")，把前 16 字节按 version 3 / variant 2 改写。
 * 为什么要算：ops.json 里的 uuid 必须和服务端认的一致，否则 op 不生效
 * （不给 op 的话 /tp /time 全被静默拒绝，我们踩过）。
 */
export function offlineUuid(name, createHash) {
  const md5 = createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest()
  md5[6] = (md5[6] & 0x0f) | 0x30 // version 3
  md5[8] = (md5[8] & 0x3f) | 0x80 // variant 2
  const hex = md5.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * 写 ops.json：把 bot 和主人加成管理员（level 4）。
 * 合并而不是覆盖 —— 别把别人已经配好的 op 冲掉。
 */
export function writeOps(dir, names, createHash) {
  const path = join(dir, 'ops.json')
  let list = []
  if (existsSync(path)) {
    try { list = JSON.parse(readFileSync(path, 'utf8')) } catch { list = [] }
    if (!Array.isArray(list)) list = []
  }
  for (const name of names.filter(Boolean)) {
    const uuid = offlineUuid(name, createHash)
    const existing = list.find((o) => o && (o.uuid === uuid || o.name === name))
    if (existing) { existing.level = 4; existing.bypassesPlayerLimit = true; existing.uuid = uuid }
    else list.push({ uuid, name, level: 4, bypassesPlayerLimit: true })
  }
  writeFileSync(path, JSON.stringify(list, null, 2) + '\n', 'utf8')
  return list
}

/**
 * 装 bot 依赖：在 agentDir 里跑 npm install。
 * 依赖不在发布包里（840MB），所以这一步必须有。
 */
export async function installAgentDeps(agentDir, onStatus) {
  const pkg = join(agentDir, 'package.json')
  if (!existsSync(pkg)) throw new Error(`agent 目录里没有 package.json：${agentDir}`)
  const nm = join(agentDir, 'node_modules')
  if (existsSync(join(nm, 'mineflayer', 'package.json'))) {
    onStatus('bot 依赖已装好，跳过')
    return { ok: true, skipped: true }
  }

  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  onStatus('正在安装 bot 依赖（mineflayer 等，约 840MB，第一次会慢）…')
  const code = await new Promise((resolve) => {
    let child
    try {
      child = spawn(npm, ['install', '--omit=dev', '--no-audit', '--no-fund'], {
        cwd: agentDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32',
      })
    } catch { resolve(-1); return }
    let lastLog = 0
    const pipe = (s) => s?.on('data', (d) => {
      const now = Date.now()
      if (now - lastLog < 1500) return   // 不要太频繁地刷状态
      lastLog = now
      const line = String(d).trim().split('\n').pop()
      if (line) onStatus('装依赖：' + line.slice(0, 80))
    })
    pipe(child.stdout); pipe(child.stderr)
    child.on('error', () => resolve(-1))
    child.on('exit', (c) => resolve(c ?? -1))
  })
  if (code !== 0) throw new Error(`npm install 失败（退出码 ${code}）。手动在 ${agentDir} 里跑一次 npm install 看报错`)
  return { ok: true }
}

/**
 * 完整的一键安装流程。
 * @param {object} c 当前配置
 * @param {(s:string)=>void} onStatus 进度回调（写回 setupStatus）
 */
export async function runSetup(c, onStatus) {
  const { createHash } = await import('node:crypto')
  const step = (s) => onStatus(s)

  // ① Java
  step('① 检查 Java 21…')
  const java = await findJava(c.javaPath)
  if (!java.ok) throw new Error(java.reason)

  // ② 服务端目录
  const dir = c.serverDir
  if (!dir) throw new Error('还没设置「服务端目录」')
  step(`② 准备服务端目录：${dir}`)
  mkdirSync(dir, { recursive: true })

  // ③ Fabric 服务端
  step('③ 安装 Fabric 服务端…')
  const srv = await installFabricServer(dir, {
    mcVersion: MC_VERSION,
    loader: FABRIC_LOADER,
    installer: FABRIC_INSTALLER,
    javaPath: java.path,
    worldName: c.worldName,
    difficulty: c.difficulty,
    gamemode: c.gamemode,
    mcPort: c.mcPort,
    onlineMode: c.onlineMode,
    levelSeed: c.levelSeed,
  }, (s) => step('③ ' + s))

  // ④ ops
  step('④ 配置管理员权限…')
  const ops = writeOps(dir, [c.botName, c.ownerName], createHash)
  step(`④ 已把 ${ops.map((o) => o.name).filter(Boolean).join('、')} 设为管理员`)

  // ⑤ bot 依赖
  step('⑤ 安装 bot 依赖…')
  if (c.agentDir && existsSync(join(c.agentDir, 'package.json'))) {
    await installAgentDeps(c.agentDir, (s) => step('⑤ ' + s))
  } else {
    step('⑤ 跳过：没找到 agent 目录（用包内自带的 agent/ 时会自动装）')
  }

  step(`✅ 安装完成。Java：${java.version}；服务端：${srv.jarPath}`)
  return { ok: true, java, server: srv, ops }
}
