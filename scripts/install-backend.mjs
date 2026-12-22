#!/usr/bin/env node
/**
 * dsh-auto-rag — one-click backend downloader (CLI version).
 *
 * Clones a BGE-M3 retrieval backend repository to a local directory, then
 * prints the Python install/start steps. The same operation is available from
 * the plugin's settings page ("一键下载后端" / "Download backend").
 *
 * Usage:
 *   node scripts/install-backend.mjs <git-repo-url> [target-dir]
 *
 * Examples:
 *   node scripts/install-backend.mjs https://github.com/vghhghkff/bge-m3-rag.git
 *   node scripts/install-backend.mjs https://github.com/vghhghkff/bge-m3-rag.git ./my-rag-backend
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const repo = process.argv[2]
const dir = resolve(process.argv[3] || './dsh-auto-rag-backend')

if (!repo) {
  console.error('用法: node scripts/install-backend.mjs <git-repo-url> [target-dir]')
  process.exit(1)
}
if (existsSync(dir)) {
  console.error(`目标目录已存在，跳过克隆: ${dir}`)
} else {
  console.log(`克隆后端: ${repo} -> ${dir}`)
  const code = await new Promise((resolveCode) => {
    const child = spawn('git', ['clone', '--depth', '1', repo, dir], { stdio: 'inherit', windowsHide: true })
    child.on('error', () => resolveCode(-1))
    child.on('exit', (c) => resolveCode(c ?? -1))
  })
  if (code !== 0) {
    console.error(`git clone 失败（退出码 ${code}）。请确认 git 已安装且仓库地址正确。`)
    process.exit(code)
  }
}

console.log(`
后端代码已就绪: ${dir}
接下来请手动完成（本插件不打包 Python 依赖和模型）:
  1. cd ${dir}
  2. 创建虚拟环境: python -m venv .venv
  3. 激活: .venv\\Scripts\\activate  (Windows) 或 source .venv/bin/activate (macOS/Linux)
  4. 安装依赖: pip install -r requirements.txt
  5. 启动服务: python app.py  (以后端仓库 README 为准)
  6. 在插件设置页把「服务地址」填成后端实际地址（默认 http://127.0.0.1:5000）
`)
