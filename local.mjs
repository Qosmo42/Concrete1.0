import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {createServer} from 'node:http'
import worker from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
for(const f of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'))
const env={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,ADMIN_EMAIL:process.env.ADMIN_EMAIL,DB:{prepare(sql){const st=db.prepare(sql);let a=[];return {bind(...p){a=p;return this},async first(){return st.get(...a)},async all(){return {results:st.all(...a)}},async run(){return {meta:st.run(...a)}}}},batch:stmts=>Promise.all(stmts.map(s=>s.run()))}}
createServer(async(req,res)=>{
 try{
 const body=[];for await(const chunk of req)body.push(chunk)
 const request=new Request('http://localhost:8174'+req.url,{method:req.method,headers:req.headers,body:body.length?Buffer.concat(body):undefined})
 const r=await worker.fetch(request,env)
 res.statusCode=r.status
 for(const [k,v] of r.headers)if(k!=='set-cookie')res.setHeader(k,v)
 if(r.headers.has('set-cookie'))res.setHeader('Set-Cookie',r.headers.getSetCookie())
 res.end(Buffer.from(await r.arrayBuffer()))
 }catch{res.writeHead(500);res.end('Local preview failed.')}
}).listen(8174,'127.0.0.1',()=>console.log('Preview http://localhost:8174'))
