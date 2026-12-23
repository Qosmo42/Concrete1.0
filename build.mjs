import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
mkdirSync('dist/server',{recursive:true})
mkdirSync('dist/.openai',{recursive:true})
const read=p=>readFileSync(p,'utf8')
const client=read('index.html').replace('/* GOOGLE_UI */',()=>read('google-ui.js'))
const jose=read('google-jose.mjs').replace(/export \{[^}]*\};\s*$/,'')
writeFileSync('dist/server/index.js',jose+'\n'+read('identity.mjs')+'\n'+read('worker.mjs').replace('HTML_TOKEN',()=>JSON.stringify(client)).replace('CATALOG_TOKEN',()=>read('catalog.json')))
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
