import pc from 'picocolors'
import type { GenReport } from '@fapi/core'

/** 终端输出规范：✔ 成功 / ⚠ 警告 / ✘ 失败；报告可读优先。 */

export const ok = (msg: string) => console.log(`${pc.green('✔')} ${msg}`)
export const warn = (msg: string) => console.log(`${pc.yellow('⚠')} ${msg}`)
export const fail = (msg: string) => console.error(`${pc.red('✘')} ${msg}`)
export const info = (msg: string) => console.log(`${pc.dim('·')} ${msg}`)
export const headline = (msg: string) => console.log(pc.bold(msg))

export function renderGenReport(report: GenReport, forceMode: boolean): void {
  headline(`${report.project}`)
  if (report.skippedUnchanged) {
    info(`文档未变化（doc ${report.docHash}），跳过重新生成（${report.endpointCount} 端点）`)
    return
  }
  console.log(pc.dim(`  v${report.version?.from} → v${report.version?.to}   doc ${report.docHash}   端点 ${report.endpointCount}`))
  for (const a of report.diff.added) console.log(`  ${pc.green('+')} ${a}`)
  for (const r of report.diff.removed) console.log(`  ${pc.red('-')} ${r}`)
  for (const c of report.diff.changed) console.log(`  ${pc.yellow('~')} ${c}`)
  if (!report.diff.added.length && !report.diff.removed.length && !report.diff.changed.length) {
    info('与上一版本相比无端点变更')
  }
  console.log(pc.dim(`  生成 ${report.written.length} 个文件${report.createdHttpAdapter ? `（含首次创建的请求实例 ${report.createdHttpAdapter}）` : ''}`))
  if (report.removedFiles.length) {
    console.log(pc.dim(`  清理 ${report.removedFiles.length} 个已从文档移除的生成文件`))
    for (const f of report.removedFiles.slice(0, 8)) console.log(pc.dim(`    ${pc.red('-')} ${f}`))
    if (report.removedFiles.length > 8) console.log(pc.dim(`    … 共 ${report.removedFiles.length} 个`))
  }
  for (const s of report.skippedModified) {
    warn(`跳过已手改文件：${s}${forceMode ? '' : '（--force 可覆盖）'}`)
  }
  for (const w of report.warnings) warn(w)
  console.log('')
}
