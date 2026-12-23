import { existsSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

/** 定位调试工作台的静态资源目录，按优先级：
 *  1. monorepo：@fapi/ui 包的 dist
 *  2. monorepo：相对 server 包的 ../ui/dist
 *  3. 发布包（fapi）：随包分发的 dist/ui（构建时由 cli 打包复制） */

export function locateUiDist(): string | undefined {
  try {
    const req = createRequire(import.meta.url)
    const pkgPath = req.resolve('@fapi/ui/package.json')
    const dist = path.join(path.dirname(pkgPath), 'dist')
    if (existsSync(path.join(dist, 'index.html'))) return dist
  } catch {
    /* 未安装 @fapi/ui（发布形态） */
  }
  const candidates = [
    path.resolve(import.meta.dirname ?? '.', 'ui'), // 发布包：fapi/dist/ui
    path.resolve(import.meta.dirname ?? '.', '../../ui/dist'), // monorepo：packages/server → packages/ui
  ]
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'index.html'))) return dir
  }
  return undefined
}
