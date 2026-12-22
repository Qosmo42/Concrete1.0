import mineflayer from 'mineflayer'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { mineflayer: viewer } = require('prismarine-viewer')

const bot = mineflayer.createBot({ host:'127.0.0.1', port:25565, username:'ViewKeep', auth:'offline', version:'1.21.1' })
bot.once('spawn', async () => {
  viewer(bot, { port: 3111, firstPerson: true })
  console.log('VIEWER_READY on 3111')
})
bot.on('error', e=>console.log('ERR', e.message))
// 保持进程常驻
setInterval(()=>{}, 10000)
