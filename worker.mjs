const {cities,days,seed}=CATALOG_TOKEN
const html=HTML_TOKEN
function check(ok,msg='Action unavailable.',code=400){if(!ok)throw Object.assign(Error(msg),{status:code})}
const guard=ok=>check(ok,'Access denied.',403)
function str(v,n,optional=false){if(optional&&v==null)return '';check(typeof v==='string'&&v.length<=n&&(optional||v.trim()),'Check the required fields and their lengths.');return v.trim()}
const stamp=()=>new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
function eligible(dob){
 check(typeof dob==='string'&&/^\d{4}-\d\d-\d\d$/.test(dob)&&Number.isFinite(Date.parse(dob))&&new Date(dob).toISOString().slice(0,10)===dob,'Enter a valid date of birth.')
 let today=new Date(Date.now()+19800000).toISOString().slice(0,10)
 let age=+today.slice(0,4)-Number(dob.slice(0,4))-Number(today.slice(5)<dob.slice(5))
 check(age>=18&&age<=23,'Applicants must be 18–23 years old.')
}

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/ https://gmail.googleapis.com https://openidconnect.googleapis.com; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data:; base-uri 'none'; frame-ancestors 'self'; form-action 'self'"}
export default {async fetch(req,env){
 const url=new URL(req.url)
 if(url.pathname==='/')return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
 if(!url.pathname.startsWith('/api/'))return new Response('Not found',{status:404})
 try{
 const op=url.pathname.slice(5)
 let d={}
 if(req.method==='POST'){
 guard(req.headers.get('origin')===url.origin&&req.headers.get('content-type')==='application/json')
 let raw=await req.text();check(raw.length<16384);d=JSON.parse(raw);check(d&&typeof d==='object')
 }else guard(req.method==='GET'&&op==='state')
 const session=await googleSession(req,env,op,d)
 if(session instanceof Response)return session
 const uid=session?'google:'+session.subject:null,email=session?.email||''
 const isOwner=!!session?.authoritative&&!!email&&email===env.ADMIN_EMAIL
 const db=env.DB
 const stmt=(sql,params)=>params.length?db.prepare(sql).bind(...params):db.prepare(sql)
 const one=(sql,...p)=>stmt(sql,p).first(),all=async(sql,...p)=>(await stmt(sql,p).all()).results,run=async(sql,...p)=>(await stmt(sql,p).run()).meta
 const byId=id=>one('SELECT * FROM users WHERE id=?',id)
const getJob=id=>one('SELECT j.*,u.review FROM jobs j LEFT JOIN users u ON u.id=j.owner WHERE j.id=?',id)
const live=j=>j&&!j.closed&&!j.hidden&&(!j.owner||j.review==='Approved')
const admin=u=>u?.role==='Admin'
async function state(u){
 const self=u?.id||-1,staff=admin(u)
 const apps=!u||staff?[]:(await all('SELECT a.* FROM applications a JOIN jobs j ON j.id=a.job WHERE a.uid=? OR j.owner=? ORDER BY a.id DESC',self,self)).map(a=>({...JSON.parse(a.body),id:a.id,job:a.job,status:a.status}))
 const jobs=(await all('SELECT j.*,u.review FROM jobs j LEFT JOIN users u ON u.id=j.owner ORDER BY j.owner IS NULL,j.id DESC')).filter(j=>staff||live(j)||j.owner===self||apps.some(a=>a.job===j.id)).map(j=>({...JSON.parse(j.body),id:j.id,owner:j.owner===self?u.email:null,closed:!live(j),paused:!!j.closed,hidden:!!j.hidden}))
 return {clientId:env.GOOGLE_CLIENT_ID||null,googleSubject:session?.subject||null,isOwner,isSigned:!!uid,email,user:u?{name:u.name,email:u.email,role:u.role,dob:u.dob,review:u.review}:null,jobs,apps,
 profiles:u?{[u.email]:JSON.parse(u.profile)}:{},saved:(await all('SELECT job AS id FROM saves WHERE uid=?',self)).map(s=>({...s,user:u.email})),
 employers:staff?(await all("SELECT id,name,email,review,profile FROM users WHERE role='Employer' ORDER BY id DESC")).map(e=>({...e,profile:JSON.parse(e.profile)})):[],
 audit:staff?await all('SELECT action,target,at FROM audit ORDER BY id DESC LIMIT 30'):[],
 counts:staff?await one("SELECT (SELECT count(*) FROM users WHERE role='Applicant') applicants,(SELECT count(*) FROM applications) applications"):{}}
}

 async function handle(){
 let role=req.headers.get('x-portal-role')||'Guest'
 if(!uid||role==='Guest'){guard(op==='state');return state(null)}
 guard(['Employer','Applicant','Admin'].includes(role)&&email)
 if(role==='Admin')guard(isOwner)
 const identity=JSON.stringify([uid,role])
 let u=await one('SELECT * FROM users WHERE identity=?',identity)
 if(!u&&(op==='register'||role==='Admin'&&op==='login')){
 if(role==='Applicant')eligible(d.dob)
 await run('INSERT OR IGNORE INTO users(identity,email,name,role,dob,review) VALUES(?,?,?,?,?,?)',identity,email,role==='Admin'?'Administrator':str(d.name,45),role,role==='Applicant'?d.dob:null,role==='Employer'?'Pending':'Approved')
 u=await one('SELECT * FROM users WHERE identity=?',identity)
 }
 if(u&&u.email!==email){await run('UPDATE users SET email=? WHERE id=?',email,u.id);u.email=email}
 if(op==='state'||op==='login'||op==='register')return state(u)
 guard(u)
  const applicant=u.role==='Applicant',employer=u.role==='Employer',approved=employer&&u.review==='Approved'
 const id=Number.isSafeInteger(d.id)?d.id:-1
 const j=await getJob(id)
 if(op==='profile'){
  guard(applicant||employer);check(cities.includes(d.city))
  let p={contact:str(d.contact,48),city:d.city,week:{}}
  if(applicant){
   p.college=str(d.college,80,true);p.bio=str(d.bio,250,true)
   for(let x of days)if(d.week?.[x]){let v=d.week[x];check(Array.isArray(v)&&v.length===2&&v.every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))&&v[0]<v[1],'Invalid hours.');p.week[x]=v}
   check(Object.keys(p.week).length>=2,'Select two or more days.')
  }else p.area=str(d.area,45)
  await run('UPDATE users SET profile=? WHERE id=?',JSON.stringify(p),u.id)
 }else if(op==='review'||op==='moderate'){
  guard(admin(u))
  if(op==='review'){let e=await byId(id);guard(e?.role==='Employer');check(['Approved','Suspended','Pending'].includes(d.review));check(d.review!=='Approved'||JSON.parse(e.profile).area,'Employer must complete the business profile first.');await run('UPDATE users SET review=? WHERE id=?',d.review,id)}
  else{check(j&&typeof d.hidden==='boolean');await run('UPDATE jobs SET hidden=? WHERE id=?',+d.hidden,id)}
  await run('INSERT INTO audit(actor,action,target,at) VALUES(?,?,?,?)',u.id,op==='review'?d.review+' employer':d.hidden?'Hid listing':'Restored listing',id,stamp())
 }else if(op==='post'){
  guard(approved);let body={title:str(d.title,50),company:u.name,desc:str(d.desc,500),area:str(d.area,40),city:d.city}
  check(cities.includes(d.city))
  for(let [k,min,max] of [['pay',1,10000],['start',0,23],['end',1,24],['min',2,7],['category',1,5]]){check(Number.isInteger(d[k])&&d[k]>=min&&d[k]<=max);body[k]=d[k]}
  check(d.end-d.start>=3&&d.end-d.start<=8,'Shifts must last 3–8 hours.')
  if(d.id!=null){guard(j?.owner===u.id);check(!await one('SELECT id FROM applications WHERE job=?',id),'This job already has applications. Create a new listing.');await run('UPDATE jobs SET body=? WHERE id=?',JSON.stringify(body),id)}
  else await run('INSERT INTO jobs(owner,body) VALUES(?,?)',u.id,JSON.stringify(body))
 }else if(op==='toggle'){
  guard(approved&&j?.owner===u.id);await run('UPDATE jobs SET closed=1-closed WHERE id=?',id)
 }else if(op==='save'){
  guard(applicant&&live(j));if(!(await run('DELETE FROM saves WHERE uid=? AND job=?',u.id,id)).changes)await run('INSERT INTO saves VALUES(?,?)',u.id,id)
 }else if(op==='apply'){
  guard(applicant&&live(j)&&j.owner);eligible(u.dob)
  let p=JSON.parse(u.profile),job=JSON.parse(j.body)
  check(Array.isArray(d.days)&&d.days.every(x=>days.includes(x))&&new Set(d.days).size===d.days.length&&d.days.length>=job.min,'Check minimum days.')
  let body={name:p.contact||u.name,user:u.email,college:p.college,bio:p.bio,msg:str(d.msg,300,true),days:d.days,events:[{status:'Applied',time:stamp()}],date:stamp()}
  check((await run('INSERT OR IGNORE INTO applications(uid,job,body,status) VALUES(?,?,?,?)',u.id,id,JSON.stringify(body),'Applied')).changes,'Already applied.',409)
 }else if(op==='transition'){
  let a=await one('SELECT * FROM applications WHERE id=?',id);check(a)
  let job=await getJob(a.job),s=d.status,b=JSON.parse(a.body)
  guard((applicant&&u.id===a.uid&&(s==='Withdrawn'||s==='Hired'&&a.status==='Offered'&&job.review==='Approved'&&!job.hidden))||(approved&&job.owner===u.id&&!job.hidden&&['Applied','Shortlisted','Interview','Offered','Rejected'].includes(s)))
  check(['Applied','Shortlisted','Interview','Offered'].includes(a.status)&&d.from===a.status,'Application changed. Refresh and try again.',409)
  if(s==='Interview'){let m=d.meeting;check(m&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(m.when)&&Date.parse(m.when+':00+05:30')>Date.now(),'Choose a future interview.');b.meeting={when:m.when,place:str(m.place,180),notes:str(m.notes,300,true)}}
  b.events.push({status:s,time:stamp()});check((await run('UPDATE applications SET status=?,body=? WHERE id=? AND status=?',s,JSON.stringify(b),id,a.status)).changes,'Please refresh.',409)
 }else check(false,'Unknown action.',404)
 return state(await byId(u.id))
}


 if(op==='state'&&!await one('SELECT id FROM jobs LIMIT 1')){
 await db.batch(seed.map(j=>db.prepare('INSERT OR IGNORE INTO jobs(id,body) VALUES(?,?)').bind(j.id,JSON.stringify({...j,sample:true}))))
 }
 return Response.json(await handle(),{headers})
 }catch(e){if(!e.status)console.error(e.message);return Response.json({error:e.status?e.message:'Service unavailable. Please refresh.'},{status:e.status||500,headers})}
}}
