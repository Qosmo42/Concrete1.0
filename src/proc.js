// 启动子进程，逐行读输出。所有适配器都走这里。
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'

const live = new Set()

function killGroup(child, sig) {
  try { process.kill(-child.pid, sig) } catch { /* 已经退出 */ }
}

export function killAll() {
  for (const child of live) killGroup(child, 'SIGTERM')
}

export function runProcess({ bin, args, cwd, env, input = '', signal, onLine, onStart, timeoutMs = 20 * 60_000 }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return resolve({ code: null, stderr: '', aborted: true, timedOut: false })
    // detached：自成一个进程组，取消时能连同它的子进程一起停掉
    const child = spawn(bin, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    live.add(child)
    let buf = '', stderr = '', aborted = false, timedOut = false, killTimer
    const decoder = new StringDecoder('utf8')

    const stop = () => {
      killGroup(child, 'SIGTERM')
      killTimer = setTimeout(() => killGroup(child, 'SIGKILL'), 4000)
    }
    const onAbort = () => { aborted = true; stop() }
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => { timedOut = true; stop() }, timeoutMs)
    const cleanup = () => {
      live.delete(child)
      clearTimeout(timer)
      clearTimeout(killTimer)
      signal?.removeEventListener('abort', onAbort)
    }

    child.stdout.on('data', chunk => {
      buf += decoder.write(chunk)
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const line of lines) if (line.trim()) onLine?.(line)
    })
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000) })
    child.stdin.on('error', () => {}) // 子进程提前退出时的 EPIPE
    // 有 onStart 时标准输入保持打开，运行中可以继续对话，由调用方负责关
    if (onStart) { child.stdin.write(input); onStart(child.stdin) } else child.stdin.end(input)
    child.on('error', err => { cleanup(); reject(err) })
    child.on('close', code => {
      if (buf.trim()) onLine?.(buf)
      cleanup()
      resolve({ code, stderr, aborted, timedOut })
    })
  })
}

const EXTRA_DIRS = [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']

// 先看环境变量，再看 PATH 和常见目录，最后看各家自己的备用位置
export function findBinary(name, { env, preferred = [], fallbacks = [] } = {}) {
  if (env && process.env[env]) return process.env[env]
  const dirs = [...(process.env.PATH ?? '').split(delimiter), ...EXTRA_DIRS].filter(Boolean)
  for (const path of [...preferred, ...dirs.map(d => join(d, name)), ...fallbacks]) {
    try { accessSync(path, constants.X_OK); return path } catch { /* 下一个 */ }
  }
  return null
}

// 一家 AI 的对话用到窗口的这个比例，就让它自己压缩，然后接着做
export const COMPACT_AT = .85

export function parseJson(text) {
  try { return JSON.parse(text) } catch { return null }
}

export function failure(proc, message) {
  if (proc.aborted) return Object.assign(new Error('已取消'), { cancelled: true })
  if (proc.timedOut) return new Error('超时，已停止')
  return new Error(message || proc.stderr.trim().slice(-600) || `命令退出，代码 ${proc.code}`)
}

// 外接工具是哪来的，给人看：网址显示域名，Mac 软件显示软件名
export function sourceOf(target) {
  const app = target.match(/\/([^/]+)\.app\//)?.[1]
  if (app) return `这台电脑上的「${app}」`
  const host = target.match(/^https?:\/\/([^/:\s]+)/)?.[1]
  return host && !/^(127\.|localhost)/.test(host) ? host : '装在这台电脑上'
}
