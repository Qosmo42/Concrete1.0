// 配置存盘：~/.dsh/real-life/config.json
//
// 为什么不用宿主配置树（cordis 的 Config）：
//   本插件按本地目录 link 安装，宿主是 npm 安装版，@deepseek-ai/* 在插件源码目录里解析不到；
//   而且设置项有 20 多项，写成 json 更省事，手改文件也能在下一拍生效（mtime 轮询）。

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { DEFAULTS } from './engine.mjs'

export function createSettingsStore(dir) {
  const file = join(dir, 'config.json')
  let cache = { ...DEFAULTS }
  let stamp = ''

  const mtime = () => {
    try {
      const s = statSync(file)
      return `${s.mtimeMs}:${s.size}`
    } catch {
      return ''
    }
  }

  const read = () => {
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      return value !== null && typeof value === 'object' ? value : {}
    } catch {
      return {}
    }
  }

  const write = (value) => {
    try {
      mkdirSync(dir, { recursive: true })
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
      renameSync(tmp, file)
      stamp = mtime()
      return true
    } catch {
      // 只读目录或磁盘满：留在内存里，下次重启回到默认值
      return false
    }
  }

  function load() {
    cache = { ...DEFAULTS, ...read() }
    stamp = mtime()
    return cache
  }

  /** 文件被手改过（或另一个实例写盘）就重新读；返回是否变过。 */
  function sync() {
    const next = mtime()
    if (!next || next === stamp) return false
    stamp = next
    cache = { ...DEFAULTS, ...read() }
    return true
  }

  function patch(values) {
    cache = { ...cache, ...(values || {}) }
    write(cache)
    return cache
  }

  function get() {
    return cache
  }

  load()

  return { file, dir, get, load, sync, patch }
}