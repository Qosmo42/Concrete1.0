const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const random=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')
async function fingerprint(token){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function cookie(req,key){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1)}
const sessionKey='__Host-sbuser',challengeKey='__Host-sbchallenge'
function setCookie(key,val,age){return key+'='+val+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age}
async function googleSession(req,env,op,d){
 const cid=env.GOOGLE_CLIENT_ID,raw=cookie(req,sessionKey),now=Date.now()
 const digest=raw?await fingerprint(raw):null
 const db=env.DB
 if(op==='signout'){
  if(digest)await db.prepare('DELETE FROM google_sessions WHERE digest=?').bind(digest).run()
  return Response.json({ok:true},{headers:{...headers,'Set-Cookie':setCookie(sessionKey,'',0)}})
 }
 if(op==='challenge'||op==='authenticate'){
  check(cid,'Google sign-in is awaiting configuration.',503)
  if(op==='challenge'){
   const nonce=random()
   return Response.json({nonce},{headers:{...headers,'Set-Cookie':setCookie(challengeKey,nonce,300)}})
  }
  const nonce=cookie(req,challengeKey)
  guard(nonce&&typeof d.credential==='string')
  let claims
  try{
   claims=(await jwtVerify(d.credential,googleKeys,{audience:cid,issuer:['https://accounts.google.com','accounts.google.com'],algorithms:['RS256'],requiredClaims:['exp','iat','email','sub','nonce'],maxTokenAge:300,clockTolerance:5})).payload
  }catch{check(false,'Google sign-in failed. Please try again.',401)}
  guard(claims.nonce===nonce&&claims.email_verified===true&&typeof claims.sub==='string'&&typeof claims.email==='string'&&(!claims.azp||claims.azp===cid))
  const email=claims.email.trim().toLowerCase()
  const token=random(),authoritative=Number(email.endsWith('@gmail.com')||!!claims.hd)
  await db.batch([db.prepare('DELETE FROM google_sessions WHERE expires<=? OR digest=?').bind(now,digest||''),db.prepare('INSERT INTO google_sessions VALUES(?,?,?,?,?)').bind(await fingerprint(token),claims.sub,email,now+28800000,authoritative)])
  const h=new Headers(headers)
  h.append('Set-Cookie',setCookie(sessionKey,token,28800))
  h.append('Set-Cookie',setCookie(challengeKey,'',0))
  return Response.json({ok:true},{headers:h})
 }
 if(!digest||!cid)return null
 return await db.prepare('SELECT subject,email,authoritative FROM google_sessions WHERE digest=? AND expires>?').bind(digest,now).first()
}
