/**
 * index.js —— mc-agent 入口：起 bot + HTTP 控制接口，常驻。
 *
 * 用法：
 *   node src/index.js                 # 默认 127.0.0.1:25565，玩家名 DeepSeek，控制口 3008
 *   MC_USERNAME=WorkBuddy node ...    # 换名字
 *
 * 环境变量：MC_HOST MC_PORT MC_USERNAME MC_VERSION MC_OWNER MC_CTRL_PORT MC_STATE_DIR
 */

import { createBot } from './bot.js'
import { startServer } from './server.js'

const CTRL_PORT = Number(process.env.MC_CTRL_PORT || 3008)
const stamp = () => new Date().toISOString().slice(11, 19)
const log = (m) => console.log(`[${stamp()}] ${m}`)

// 控制台编码：Windows 下中文日志乱码只是显示问题，不影响游戏内
process.stdout.on('error', () => {})

const agent = createBot({ logger: log })

// bot 自己断线重连是 internal 的；这里只负责第一次连接
agent.connect()

const srv = await startServer(agent, { port: CTRL_PORT, logger: log })

// 优雅退出
const shutdown = async (why) => {
  log(`退出：${why}`)
  try { await srv.close() } catch {}
  try { agent.bot?.quit?.('bye') } catch {}
  setTimeout(() => process.exit(0), 300)
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('unhandledRejection', (e) => log('未处理的 Promise 拒绝：' + (e?.message ?? e)))
process.on('uncaughtException', (e) => log('未捕获异常：' + (e?.stack ?? e)))

log('mc-agent 已启动')
