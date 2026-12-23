// Only the original owner can read the directory or manage reviewer access.
let staffTab=0,directoryRows=[]
const staffTabs=['Review queue','Users','Candidates','Applications','Admins']
async function staffLevel(uid){
 const exists=async ref=>{
  try{return (await cloud.f.getDocFromServer(ref)).exists()}
  catch(e){if(e.code==='permission-denied')return false;throw e}
 }
 if(await exists(record('private','admin')))return 2
 return await exists(record('reviewers',uid))?1:0
}
async function staffLogin(button){
 button.disabled=true
 try{
  await startAuth()
  loginBusy=true
  const {auth,sdk}=firebaseSession
  const provider=new sdk.GoogleAuthProvider()
  provider.setCustomParameters({prompt:'select_account'})
  await finishGoogle(await sdk.signInWithPopup(auth,provider),'Admin')
 }catch{note('Administrator sign-in did not finish. Please retry.')}
 finally{loginBusy=false;button.disabled=false}
}
function recordActivity(signedIn){
 const person=googleProfile(firebaseSession?.auth.currentUser)
 if(!person||!cloud?.f.setDoc)return
 const {f}=cloud
 f.setDoc(record('members',person.uid),{
  email:person.email,name:person.name.slice(0,160),signedIn,seen:f.serverTimestamp()
 }).catch(()=>{})
}
if(typeof setInterval==='function')setInterval(()=>{
 if(!document.hidden&&firebaseSession?.auth.currentUser)recordActivity(true)
},240000)
function staffNav(){
 return '<nav class=staffTabs aria-label="Administration">'+staffTabs.slice(0,db.rootAdmin?5:1).map((t,i)=>btn(t,'switchStaff('+i+')',staffTab===i?'primary':'outline')).join('')+'</nav>'
}
function switchStaff(i){
 if(!user||!db.rootAdmin||page!==4)return
 staffTab=i;directoryRows=[];admin()
}
function staffError(e){
 if(page!==4)return
 main.innerHTML='<section class="box stack"><h2>Unable to load administration</h2><p>Refresh to check access and connectivity.</p>'+btn('Refresh','refresh()','primary')+'</section>'
 taskError(e)
}
const staffDate=t=>t?.toDate?.().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})||'Unknown'
function memberStatus(m){
 if(!m.signedIn)return 'Signed out'
 return Date.now()-m.seen?.toMillis?.()<300000?'Recently active':'Last seen'
}
async function loadDirectory(){
 const run=++deskVersion,uid=user.uid,tab=staffTab,{f,store}=cloud
 directoryRows=[]
 main.innerHTML='<section class=operations>'+staffNav()+'<p>Loading records...</p></section>'
 const fetchRows=async query=>docs(await f.getDocsFromServer(query))
 const source=[null,()=>table('members'),()=>table('candidates'),
  ()=>f.query(f.collectionGroup(store,'submissions'),f.where('practice','==',false)),()=>table('reviewers')]
 const [rows,people,admins]=await Promise.all([
  fetchRows(source[tab]()),tab===2?fetchRows(table('members')):[],
  tab===1?fetchRows(table('reviewers')):[]])
 if(page!==4||run!==deskVersion||uid!==user?.uid||!db.rootAdmin)return
 const members=new Map(people.map(m=>[m.id,m.email]))
 const grants=new Set(admins.map(m=>m.id))
 directoryRows=rows.map(r=>({...r,memberEmail:members.get(r.id),reviewer:grants.has(r.id)}))
 const stamp=r=>(r.seen||r.updated||r.added)?.toMillis?.()||0
 directoryRows.sort((a,b)=>stamp(b)-stamp(a))
 const hints=['','Activity is updated every four minutes on visible pages. Recently active means seen within five minutes. Tracking began with this release.','Open a profile to review contact details, skills and availability.','Live applications across all stages, including withdrawals.','To add an admin, open Users and choose a verified account. Admins can review employers and jobs. Only you can manage access and see private records.']
 main.innerHTML='<section class=operations>'+bar('Administrator review')+staffNav()+
 '<div class="box stack"><h3>'+staffTabs[tab]+' ('+rows.length+')</h3><p>'+hints[tab]+'</p>'+
 (tab===4?'<p><b>Owner</b> &middot; '+esc(user.email)+'</p>'+btn('Add admin','switchStaff(1)','primary'):'')+
 '<input type=search placeholder="Search records" aria-label="Search records" oninput="drawRecords(this.value)"></div><div id=records class=stack></div></section>'
 drawRecords('')
}
function drawRecords(term){
 if(!db.rootAdmin||page!==4)return
 const lines=directoryRows.map((r,i)=>{
  const fields=staffTab===1?{Name:r.name,Email:r.email,Activity:memberStatus(r),'Last seen (IST)':staffDate(r.seen),Access:r.id===user.uid?'Owner':r.reviewer?'Admin':'Member'}:
   staffTab===2?{Name:r.contact,Email:r.memberEmail,City:r.city,Mobile:r.mobile,'Date of birth':r.dob,College:r.college,Experience:r.experience,Skills:r.skills,Bio:r.bio,Availability:Object.entries(r.week||{}).map(([day,v])=>day+' '+hhmm(v[0])+' - '+hhmm(v[1])).join(', '),Resume:r.resumeName}:
   staffTab===3?{Role:r.title,Company:r.company,Status:r.status,Applicant:r.name,Email:r.email,Days:r.days?.join(', '),Letter:r.letter,Interview:r.meeting,Resume:r.attached?'Attached':'None','Applied (IST)':staffDate(r.created),'Updated (IST)':staffDate(r.updated),'Job ID':r.job,'Employer ID':r.employer}:
   {Email:r.email,'Added (IST)':staffDate(r.added)}
  fields[staffTab===3?'Application ID':'User ID']=r.id
  const values=Object.values(fields)
  if(!normal(values.join(' ')).includes(normal(term)))return ''
  const action=staffTab===4?btn('Remove admin','changeReviewer('+i+',false)','outline'):
   staffTab===1&&r.id!==user.uid&&!r.reviewer?btn('Add admin','changeReviewer('+i+',true)','outline'):''
  return '<details class="box staffRecord"><summary>'+values.slice(0,3).filter(Boolean).map(esc).join(' &middot; ')+'</summary><dl>'+
    Object.entries(fields).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v||'Unavailable')+'</dd>').join('')+'</dl>'+action+'</details>'
 }).filter(Boolean)
 $('records').innerHTML=lines.join('')||'<p class=panel>No matching records.</p>'
}
function changeReviewer(i,grant){
 const row=directoryRows[i]
 if(!db.rootAdmin||page!==4||staffTab!==(grant?1:4)||!row||row.id===user.uid)return
 const label=grant?'Add admin':'Remove admin'
 form(label,'<p>'+esc(row.email)+'</p><p>'+(grant?'This account can view employer contact details, approve or suspend employers and publish or hide jobs.':'This account will lose reviewer permissions.')+'</p>',label,async()=>{
  const ref=record('reviewers',row.id),{f}=cloud
  if(grant)await f.setDoc(ref,{email:row.email,added:f.serverTimestamp()})
  else await f.deleteDoc(ref)
  modal.close();switchStaff(4)
 })
}
