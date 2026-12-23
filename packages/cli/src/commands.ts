import path from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import pc from 'picocolors'
import prompts from 'prompts'
import { Command } from 'commander'
import {
  FApiError,
  diffIR,
  generateForProject,
  loadConfig,
  loadDocument,
  readManifest,
  readSnapshot,
} from '@fapi/core'
import type { ResolvedProject } from '@fapi/shared'
import { ok, warn, fail, info, headline, renderGenReport } from './output.js'

function resolveRoot(cwd: string): string {
  return cwd
}

/** --root 选项可能是相对路径 */
function resolveOptRoot(cwd: string, dir?: string): string {
  return dir ? path.resolve(cwd, dir) : cwd
}

async function pickProjects(all: ResolvedProject[], names: string[]): Promise<ResolvedProject[]> {
  if (!names.length) return all
  const byName = new Map(all.map((p) => [p.name, p]))
  const missing = names.filter((n) => !byName.has(n))
  if (missing.length) {
    throw new FApiError('CONFIG_INVALID', `配置中不存在项目：${missing.join(', ')}`, `可用项目：${all.map((p) => p.name).join(', ')}`)
  }
  return names.map((n) => byName.get(n)!)
}

export function registerCommands(program: Command): void {
  /* ---------------- init ---------------- */
  program
    .command('init')
    .description('交互式生成 fapi.config.ts')
    .action(async () => {
      const root = resolveRoot(process.cwd())
      if (existsSync(path.join(root, 'fapi.config.ts'))) {
        const { overwrite } = await prompts({ type: 'confirm', name: 'overwrite', message: 'fapi.config.ts 已存在，覆盖？', initial: false })
        if (!overwrite) return
      }
      const promptList: prompts.PromptObject[] = [
        {
          type: 'select',
          name: 'sourceType',
          message: '接口文档来源',
          choices: [
            { title: '线上 URL', value: 'url' },
            { title: '本地文件路径', value: 'file' },
          ],
        },
        { type: 'text', name: 'url', message: '文档 URL', validate: (v: string) => (v.startsWith('http') ? true : '需以 http(s) 开头'), when: (a: any) => a.sourceType === 'url' },
        { type: 'text', name: 'path', message: '文档路径（相对当前目录）', when: (a: any) => a.sourceType === 'file' },
        { type: 'text', name: 'name', message: '项目名（kebab-case，作为生成子目录与版本空间）', initial: (a: any) => (a.url ?? a.path ?? 'project').match(/([a-zA-Z0-9-]+)(\.\w+)?$/)?.[1]?.toLowerCase() ?? 'project' },
        { type: 'select', name: 'client', message: '请求客户端', choices: [{ title: 'axios', value: 'axios' }, { title: 'fetch', value: 'fetch' }] },
      ] as unknown as prompts.PromptObject[] // when 在 @types/prompts 中缺型，运行时支持
      const answers = await prompts(promptList)
      if (!answers.name) return
      const source = answers.sourceType === 'url' ? { type: 'url', url: answers.url } : { type: 'file', path: answers.path }
      const content = `import { defineConfig } from 'fapi/config'

export default defineConfig({
  projects: [
    {
      name: '${answers.name}',
      source: ${JSON.stringify(source)},
      output: { service: 'src/api', mock: 'mocks' },
      request: { client: '${answers.client}', baseURL: '/api' },
      // 调试环境（UI 真实请求的代理白名单）：
      environments: [
        { name: 'dev', baseURL: 'http://dev-gw.example.com' },
      ],
    },
  ],
})
`
      writeFileSync(path.join(root, 'fapi.config.ts'), content)
      ok(`已生成 fapi.config.ts`)
      info('下一步：fapi gen 生成 service 与 mock；fapi ui 打开调试工作台')
    })

  /* ---------------- gen ---------------- */
  program
    .command('gen [projects...]')
    .description('解析接口文档并生成 service 与 mock 文件（含版本快照）')
    .option('-f, --force', '覆盖已手改的生成文件 / 忽略文档未变化跳过', false)
    .option('-d, --dry', '只计算不写盘', false)
    .option('--only-service', '仅生成 service', false)
    .option('--only-mock', '仅生成 mock', false)
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (projects: string[], opts: { force: boolean; dry: boolean; onlyService: boolean; onlyMock: boolean; root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      const { config } = await loadConfig(root)
      const targets = await pickProjects(config.projects, projects)
      const only = opts.onlyService ? 'service' : opts.onlyMock ? 'mock' : undefined
      headline(opts.dry ? '预演（不写盘）' : '生成中…')
      console.log('')
      let writtenTotal = 0
      for (const p of targets) {
        const report = await generateForProject({ root, project: p, force: opts.force, dry: opts.dry, only, history: config.history })
        renderGenReport(report, opts.force)
        writtenTotal += report.written.length
      }
      if (!opts.dry) ok(`完成：${targets.length} 个项目，共写入 ${writtenTotal} 个文件`)
    })

  /* ---------------- list ---------------- */
  program
    .command('list')
    .description('列出项目、端点统计与版本状态')
    .option('--json', '以 JSON 输出（供脚本消费）', false)
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (opts: { json?: boolean; root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      const { config } = await loadConfig(root)
      const manifest = readManifest(root)
      if (opts.json) {
        console.log(JSON.stringify(config.projects.map((p) => ({ ...p, manifest: manifest[p.name] ?? null })), null, 2))
        return
      }
      headline('fapi 项目')
      for (const p of config.projects) {
        const m = manifest[p.name]
        const cur = m?.versions.at(-1)
        console.log(`  ${pc.bold(p.name)}  ${cur ? pc.green(`v${m.current}`) : pc.dim('未生成')}  ${cur ? pc.dim(`${cur.summary.endpoints} 端点 · doc ${cur.docHash} · ${cur.genAt}`) : pc.dim('执行 fapi gen 开始')}`)
      }
    })

  /* ---------------- diff ---------------- */
  program
    .command('diff [project]')
    .description('对比两个版本之间的端点变更')
    .option('--from <v>', '起始版本号（默认上一版）')
    .option('--to <v>', '目标版本号（默认当前版）')
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (project: string | undefined, opts: { from?: string; to?: string; root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      const { config } = await loadConfig(root)
      const name = project ?? config.projects[0].name
      const manifest = readManifest(root)
      const entry = manifest[name]
      if (!entry) throw new FApiError('VERSION_NOT_FOUND', `项目 ${name} 尚未生成过`, '先执行 fapi gen')
      const toV = opts.to ? Number.parseInt(opts.to.replace(/^v/i, ''), 10) : entry.current
      const fromV = opts.from ? Number.parseInt(opts.from.replace(/^v/i, ''), 10) : Math.max(1, toV - 1)
      const from = readSnapshot(root, name, fromV).endpoints
      const to = readSnapshot(root, name, toV).endpoints
      const d = diffIR(from, to)
      headline(`${name}  v${fromV} → v${toV}`)
      for (const e of d.added) console.log(`  ${pc.green('+')} ${e.method.toUpperCase()} ${e.path}`)
      for (const e of d.removed) console.log(`  ${pc.red('-')} ${e.method.toUpperCase()} ${e.path}`)
      for (const c of d.changed) {
        console.log(`  ${pc.yellow('~')} ${c.id}（${c.fields.length} 处）`)
        for (const f of c.fields) console.log(pc.dim(`      ${f.path}: ${f.from} → ${f.to}`))
      }
      if (!d.added.length && !d.removed.length && !d.changed.length) info('两版本之间无变更')
    })

  /* ---------------- rollback ---------------- */
  program
    .command('rollback [project]')
    .description('把生成产物回滚到指定版本快照')
    .option('--to <v>', '目标版本号（缺省交互选择）')
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (project: string | undefined, opts: { to?: string; root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      const { config } = await loadConfig(root)
      const name = project ?? config.projects[0].name
      const manifest = readManifest(root)
      const entry = manifest[name]
      if (!entry) throw new FApiError('VERSION_NOT_FOUND', `项目 ${name} 尚未生成过`)
      let toV = opts.to ? Number.parseInt(opts.to.replace(/^v/i, ''), 10) : NaN
      if (!Number.isFinite(toV)) {
        const { v } = await prompts({
          type: 'select',
          name: 'v',
          message: `回滚 ${name} 到哪个版本？`,
          choices: entry.versions
            .slice()
            .reverse()
            .map((v) => ({ title: `v${v.v}${v.v === entry.current ? '（当前）' : ''} — ${v.genAt}`, value: v.v })),
        })
        if (!v) return
        toV = v
      }
      const snap = readSnapshot(root, name, toV)
      let restored = 0
      for (const [rel, content] of snap.files) {
        const abs = path.join(root, rel)
        const dir = path.dirname(abs)
        if (!existsSync(dir)) throw new FApiError('GEN_FAILED', `目标目录不存在：${dir}`, '产物目录应已存在（先执行过 gen）')
        writeFileSync(abs, content)
        restored++
      }
      ok(`已回滚 ${name} 到 v${toV}（还原 ${restored} 个文件）`)
      info('接口元数据未回滚，UI 仍显示最新文档')
    })

  /* ---------------- doctor ---------------- */
  program
    .command('doctor')
    .description('体检：配置合法性、文档可达性、产物一致性')
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (opts: { root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      headline('fapi doctor')
      const { config } = await loadConfig(root)
      ok(`配置有效：${config.projects.length} 个项目`)
      const manifest = readManifest(root)
      for (const p of config.projects) {
        try {
          const doc = await loadDocument(p, { root })
          ok(`文档可达（${p.name} · doc ${doc.docHash}）`)
        } catch (err) {
          fail(err instanceof FApiError ? err.toStringFull() : String(err))
          continue
        }
        const m = manifest[p.name]
        if (!m) warn(`${p.name}：尚未生成（执行 fapi gen）`)
        else {
          const cur = readSnapshot(root, p.name, m.current)
          const missing = [...cur.files.keys()].filter((rel: string) => !existsSync(path.join(root, rel)))
          if (missing.length) warn(`${p.name}：v${m.current} 快照中有 ${missing.length} 个文件已不在磁盘上`)
          else ok(`${p.name}：v${m.current} 产物完整（${cur.files.size} 文件）`)
        }
      }
    })

  /* ---------------- ui ---------------- */
  program
    .command('ui')
    .description('启动本地调试工作台（接口文档 / Mock 调试 / 真实请求 / 版本管理）')
    .option('--port <n>', '服务端口（默认取配置 ui.port）')
    .option('--no-open', '不自动打开浏览器')
    .option('--root <dir>', '业务项目根（默认当前目录）')
    .action(async (opts: { port?: string; open: boolean; root?: string }) => {
      const root = resolveOptRoot(process.cwd(), opts.root)
      const { config } = await loadConfig(root)
      const { startUi } = await import('@fapi/server')
      await startUi({ root, config, port: opts.port ? Number.parseInt(opts.port, 10) : undefined, open: opts.open })
    })
}
