import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const mineflayer = require('mineflayer')
const bot = mineflayer.createBot({ host:'127.0.0.1', port:25565, username:'master', auth:'offline', version:'1.21.1' })
bot.once('spawn', () => { setTimeout(()=>{ bot.chat('测试：goto 中断时应该直接带回这句话'); setTimeout(()=>process.exit(0), 600) }, 4000) })
bot.on('error', ()=>{})
setTimeout(()=>process.exit(0), 15000)
