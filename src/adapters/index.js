// 自动加载本目录下的所有适配器。加新 AI = 在这里放一个新文件。
//
// 每个适配器导出：
//   id, name
//   capabilities: { imageOutput, imageInput, mcp, browser, reasoning }
//     reasoning: { models: { 编号: 名字 }, defaultModel, efforts: { 编号: 名字 }, defaultEffort }，给用户选的模型和强度，没有就不给
//   detect({ fresh }) -> { found, path, version, loggedIn, hint, mcpServers: [{ id, name, note, account }], needLogin: [name], connect }
//     account 表示来自用户在这家的账号（Gmail 这类）；needLogin 是连过但登录过期的；connect 是去添加的网址；
//     fresh 表示用户点了「重新检查」，可以慢一点，但要查最新的
//   run(request) -> { text, data, files, sessionId, warnings, usage: { used, window } }
//     usage 是这个会话现在占了多少窗口，拿不到就不给
//
// request：
//   prompt       发给 AI 的文字
//   cwd          工作目录，AI 可以读里面的文件
//   sessionId    有值就接着原会话
//   ephemeral    一次性调用，不保留可续聊的记录
//   recent       声明 manageRecents 能力时，同一对话共享的主会话 ID 和后台 ID 列表
//   threadName   新主会话的标题
//   background   可续聊的后台任务，给主要对话保留侧栏位置
//   images       图片绝对路径
//   dirs         另外允许读（不能改）的文件夹
//   image        true 表示这次要出图，生成的图片放进 files
//   access       'none' 不给工具 | 'read' 只读 | 'write' 可以改工作目录里的文件
//   mcpServers   放行哪些外接工具（detect 里的 id），没列出的不能用。
//                账号里的服务：查看可以直接做，改动必须先 await onAsk；做不到先问的就只许查看
//   browser      true 表示可以用用户的 Chrome；每次操作前必须先 await onAsk
//   onAsk        ({ app, steps: [一句话], page }) => Promise<boolean>，用户同意才是 true
//   params       { model, ... }，不支持的要放进 warnings，不能悄悄忽略
//   effort       思考强度，reasoning.efforts 里的编号
//   schema       JSON Schema；有值时把解析好的对象放进 data
//   signal       AbortSignal
//   narrate      true 表示请它边做边说思路（本来就会给思考摘要的可以忽略）
//   onProgress   (一句话) => void
//   onTrace      (kind, 文字, more) => void，把过程给用户看；more 为 true 表示接在上一条后面
//                kind：'think' 思考 | 'say' 说的话 | 'do' 做的动作 | 'note' 提示（比如压缩了）
//
// 长对话：用到窗口的 COMPACT_AT 时，适配器要让 AI 自动压缩，然后接着做。
//
// 失败时抛 Error；用户取消时 error.cancelled = true。
import { readdirSync } from 'node:fs'

const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.js') && f !== 'index.js').sort()
export const adapters = Object.fromEntries(
  (await Promise.all(files.map(f => import(`./${f}`)))).map(m => [m.default.id, m.default]))
