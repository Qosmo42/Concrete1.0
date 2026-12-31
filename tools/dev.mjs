import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {extname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {buildPlayer} from './build.mjs'
import {getAsset, chunks} from './assets.mjs'

const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp',
  '.ico':'image/x-icon','.bin':'application/octet-stream'}
const files = new Set(['index.html','game.js','game.css','press.svg','touch.png','cover.jpg',
  'favicon.ico','LICENSE','THIRD_PARTY_NOTICES.txt'])

export async function serve({dist=false,port=0} = {}) {
  const root = dist ? 'dist' : '.cache/player'
  if (!dist) await buildPlayer(root,true)
  const server = createServer(async (req,res) => {
    if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end()
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host)) return res.writeHead(403).end()
    const name = req.url.split('?')[0].slice(1) || 'index.html'
    try {
      let path = join(root,name)
      if (name.startsWith('data/') && chunks.has(name.slice(5))) {
        if (!dist) path = await getAsset(name.slice(5))
      } else if (!files.has(name) && !/^cards\/[a-z]+-\d+\.webp$/.test(name)) {
        return res.writeHead(404).end()
      }
      const info = await stat(path)
      res.writeHead(200,{'Content-Type':types[extname(name)] || 'text/plain; charset=utf-8',
        'Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      if (req.method === 'HEAD') return res.end()
      const stream = createReadStream(path)
      res.on('close',() => stream.destroy())
      stream.on('error',() => res.destroy()).pipe(res)
    } catch (err) {
      console.error(err.message)
      res.writeHead(err.code === 'ENOENT' ? 404 : 502).end()
    }
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve({dist:process.argv.includes('--dist'), port:Number(process.env.PORT || 4173)})
  console.log('Press It All at http://127.0.0.1:' + server.address().port + '/')
}
