import {DatabaseSync} from 'node:sqlite'
import './firebase-test.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import worker from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_portal.sql','utf8'))
db.exec(readFileSync('drizzle/0001_sessions.sql','utf8'))
const env={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',ADMIN_EMAIL:'owner@example.test',DB:{prepare(sql){const st=db.prepare(sql);let a=[];return {bind(...p){a=p;return this},async first(){return st.get(...a)},async all(){return {results:st.all(...a)}},async run(){return {meta:st.run(...a)}}}},batch:stmts=>Promise.all(stmts.map(s=>s.run()))}}
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey)
globalThis.fetch=async url=>{assert.equal(String(url),'https://www.googleapis.com/oauth2/v3/certs');return Response.json({keys:[{...jwk,kid:'test',alg:'RS256'}]})}
const cookies={}
const post=(op,body,cookie='')=>worker.fetch(new Request('https://test.local/api/'+op,{method:'POST',headers:{origin:'https://test.local','content-type':'application/json',cookie},body:JSON.stringify(body)}),env)
async function signIn(id,wrong=false){
 const challenge=await post('challenge',{}),{nonce}=await challenge.json()
 const now=Math.floor(Date.now()/1000)
 const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url')
 const input=encode({alg:'RS256',kid:'test'})+'.'+encode({iss:'https://accounts.google.com',sub:id,aud:wrong?'wrong':env.GOOGLE_CLIENT_ID,nonce,iat:now,exp:now+600,email:id+'@example.test',email_verified:true,hd:'example.test'})
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(input))
 const resp=await post('authenticate',{credential:input+'.'+Buffer.from(signature).toString('base64url')},challenge.headers.get('set-cookie').split(';')[0])
 if(wrong){assert.equal(resp.status,401);return}
 assert.equal(resp.status,200)
 cookies[id]=resp.headers.getSetCookie()[0].split(';')[0]
}
await signIn('invalid',true)
for(let id of ['tester','cafe','owner','stranger'])await signIn(id)
function as(id,role){return async(op='state',d,expected=200)=>{
let res=await worker.fetch(new Request('https://test.local/api/'+op,{method:d?'POST':'GET',headers:{'content-type':'application/json',origin:'https://test.local','x-portal-role':role,cookie:cookies[id]||''},body:d?JSON.stringify(d):undefined}),env)
let v=await res.json();assert.equal(res.status,expected,op+' '+v.error);return v}}
let e=as('cafe','Employer'),a=as('tester','Applicant'),admin=as('owner','Admin'),guest=as('viewer','Guest')
assert.equal((await guest()).jobs.length,12)
await as('stranger','Admin')('login',{},403)
await admin('login',{})
await a('register',{name:'Test',dob:'2019-01-01'},400)
await a('register',{name:'Test',dob:(new Date().getFullYear()-20)+'-01-01'})
await e('register',{name:'Cafe'})
await e('profile',{contact:'Manager',area:'Baner',city:'Pune'})
let listing={title:'Chef',city:'Pune',area:'Baner',pay:100,min:2,start:12,end:16,desc:'Cook',category:1}
await e('post',listing,403)
await admin('review',{id:(await admin()).employers[0].id,review:'Approved'})
let id=(await e('post',listing)).jobs[0].id
await a('apply',{id,days:['Mon']},400)
let app=(await a('apply',{id,days:['Mon','Tue']})).apps[0]
await a('apply',{id,days:['Mon','Tue']},409)
assert.equal((await guest()).apps.length,0)
await e('transition',{id:app.id,status:'Offered',from:'Applied'})
await a('transition',{id:app.id,status:'Hired',from:'Offered'})
assert.equal((await e()).apps[0].status,'Hired')
await admin('moderate',{id,hidden:true})
assert.equal((await guest()).jobs.length,12)
await post('signout',{},cookies.tester);assert.equal((await a()).isSigned,false)
const html=await (await worker.fetch(new Request('https://test.local/'),env)).text()
const code=html.split('<script>')[1].split('</script>')[0];new Function(code)
const raw=new Function(code.slice(code.indexOf('function encode64'),code.indexOf('async function invite'))+';return rawMail')()
const mime=Buffer.from(raw('test@example.test','Interview','Pune, 10 AM · ₹150'),'base64url').toString()
assert(mime.startsWith('To: test@example.test'))
assert.throws(()=>raw('example@foo.test\r\nBcc:other@foo.test','Hello','Hello'))
console.log('Worker pilot tests passed, including Google session, rejection, signout and Gmail message format')
