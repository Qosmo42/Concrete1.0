import { Command } from 'commander'
import { FApiError } from '@fapi/core'
import { fail } from './output.js'
import { registerCommands } from './commands.js'

const program = new Command()

program
  .name('fapi')
  .description('面向前端开发的 API 全流程管理工具：Swagger → Service/Mock + dev 拦截 + 本地调试 UI')
  .version('0.1.0')

registerCommands(program)

export async function runCli(argv: string[]): Promise<void> {
  try {
    await program.parseAsync(argv)
  } catch (err) {
    if (err instanceof FApiError) {
      fail(err.toStringFull())
      process.exitCode = err.code === 'CONFIG_INVALID' ? 1 : err.code === 'DOC_UNREACHABLE' || err.code === 'DOC_INVALID' ? 2 : err.code === 'GEN_FAILED' ? 3 : 4
    } else {
      fail(err instanceof Error ? err.message : String(err))
      process.exitCode = 3
    }
  }
}
