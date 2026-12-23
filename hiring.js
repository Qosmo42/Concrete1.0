const record=(...s)=>cloud.f.doc(cloud.store,...s)
const table=(...s)=>cloud.f.collection(cloud.store,...s)
const docs=s=>s.docs.map(d=>({...d.data(),id:d.id}))
const activeHiring=['Applied','Shortlisted','Interview','Offered']
let pipelineRows=[],team=[],roles=[],deskVersion=0
let stopMatches=()=>{},watchKey=''
function watchMatches(){
 const key=db.alert&&user?user.uid+JSON.stringify(db.alert):''
 if(key===watchKey)return
 stopMatches();watchKey=key
 if(!key)return
 const {f}=cloud
 const query=f.query(table('publishedJobs'),f.where('open','==',true),f.limit(100))
 let initial=true
 stopMatches=f.onSnapshot(query,s=>{
  if(key!==watchKey||!user||!db.alert)return
  const fresh=s.docChanges().some(c=>c.type==='added'&&alertMatches(db.alert,c.doc.data()))
  if(!initial&&fresh){
   note('New job matches your alert. Refresh to view.')
   if(page===0&&!modal.open&&selectedJob===null)refresh()
  }
  initial=false
 },()=>{watchKey='';note('Live alerts unavailable. Refresh to retry.')})
}

async function settingsFor(target,uid){
 const {f}=cloud
 const [admin,alert]=await Promise.all([
 staffLevel(uid),
 f.getDoc(record('candidates',uid,'alerts','search'))])
 target.isOwner=!!admin;target.rootAdmin=admin===2
 if(alert.exists())target.alert=alert.data()
}
function bar(title,actions=''){
 return '<div class="between break panel"><h2>'+esc(title)+'</h2><div class="row break">'+actions+btn('Refresh','refresh()','outline')+'</div></div>'
}
function statRow(values){return '<div class=metrics>'+values.map(([n,t])=>'<div><strong>'+Number(n)+'</strong><small>'+esc(t)+'</small></div>').join('')+'</div>'}
function taskError(e){note(e.code==='permission-denied'?'Access changed. Refresh and try again.':e.message||'Please retry.')}
function desk(){return loadConsole(false).catch(taskError)}
function openAdmin(){
 if(!user||!db.isOwner)return
 selectedJob=null;page=4
 if(window.location&&window.location.hash!=='#admin')window.history.pushState(null,'','#admin')
 render();window.scrollTo(0,0)
}
function adminRoute(){
 if(user&&db.isOwner){page=4;return admin()}
 main.innerHTML='<section class="box stack candidate staffLogin"><span class=badge>Restricted access</span><h2>Administrator sign in</h2>'+(user||firebaseSession?.auth.currentUser?'<p>This account does not have administrator access.</p>'+btn('Switch account','signOut()','outline'):'<p>Use your authorized Google account to review employers and job listings.</p>'+btn('Sign in with Google','staffLogin(this)','primary'))+btn('Browse jobs','go(0)','outline')+'</section>'
}
function admin(){
 if(!user||!db.isOwner)return
 return (db.rootAdmin&&staffTab?loadDirectory():loadConsole(true)).catch(staffError)
}
async function loadConsole(staff){
 const uid=user.uid,run=++deskVersion,{f}=cloud
 const valid=()=>run===deskVersion&&user?.uid===uid&&page===(staff?4:3)
 main.innerHTML='<div class=panel>Loading dashboard…</div>'
 const org=await f.getDoc(record('employers',uid))
 if(!valid())return
 const business=org.data()
 if(!staff&&!business)return registerCompany()
 if(!staff&&business.review!=='Approved'){
  main.innerHTML='<section class=candidate>'+bar('Employer dashboard')+'<div class="box stack"><h3>'+esc(business.company)+'</h3><p>Verification status: '+esc(business.review)+'</p><p>'+(business.review==='Pending'?'Your registration is under review. You can post jobs after approval.':'Posting and applicant access are suspended.')+'</p></div></section>'
  return
 }
 const jobs=table('publishedJobs')
 const [list,people]=await Promise.all([f.getDocs(staff?jobs:f.query(jobs,f.where('employer','==',uid))),f.getDocs(staff?table('employers'):table('employers',uid,'inbox'))])
 if(!valid())return
 const rows=staff?[]:await Promise.all(docs(people).map(async p=>{
  const ref=record('candidates',p.uid,'submissions',p.job)
  try{const d=await f.getDoc(ref);if(d.exists()&&d.data().employer===uid&&!d.data().practice)return {...d.data(),ref}}catch(e){if(e.code!=='permission-denied')throw e}
 }))
 if(!valid())return
 team=staff?docs(people).sort((a,b)=>Number(b.review==='Pending')-Number(a.review==='Pending')):[]
 pipelineRows=rows.filter(Boolean).sort((a,b)=>b.updated.toMillis()-a.updated.toMillis())
 roles=docs(list).sort((a,b)=>(staff?Number(b.review==='Pending')-Number(a.review==='Pending'):0)||Number(b.id)-Number(a.id))
 const pending=team.filter(x=>x.review==='Pending').length
 main.innerHTML='<section class=operations>'+bar(staff?'Administrator review':business.company,staff?btn('Test Gmail','testGmail()','outline'):btn('Post a job','postRole()','primary'))+
 (staff?staffNav():'')+statRow([[roles.length,'Listings'],[roles.filter(x=>x.open).length,'Open'],[roles.filter(x=>x.review==='Pending').length,'Pending review'],staff?[pending,'New employers']:[pipelineRows.length,'Applications']])+
 (staff?'<h3>Employer verification</h3><p>Verify business details and work email independently before approval. Suspending an employer blocks new applications and applicant access. Hide open listings separately.</p>'+team.map((o,i)=>'<article class="box stack"><b>'+esc(o.company)+' · '+esc(o.review)+'</b><p>'+esc(o.email)+' · '+esc(o.area)+'</p><p>'+esc([o.kind,o.contact,o.mobile,o.city,o.site].filter(Boolean).join(' / '))+'</p><div class="row break">'+(o.review!=='Approved'?btn('Approve employer','reviewItem(true,'+i+',1)','primary'):'')+(o.review!=='Suspended'?btn('Suspend','reviewItem(true,'+i+',0)','outline'):'')+'</div></article>').join('')+(team.length?'':'<p>No verification requests yet.</p>'):'')+
 '<h3>Job listings</h3>'+(roles.map((j,i)=>'<article class="box stack"><div class="between break"><b>'+esc(j.title)+' · '+esc(j.company)+'</b><span class=badge>'+esc(j.review)+'</span></div><p>'+esc(j.area)+', '+esc(j.city)+' · '+money(j.pay)+'/hr · '+hours(j)+' · '+j.min+' days/week</p><p>'+esc(j.desc)+'</p><div class="row break">'+(staff?(j.open?'':btn('Approve and publish','reviewItem(false,'+i+',1)','primary'))+btn('Hide','reviewItem(false,'+i+',0)','outline'):j.open?btn('Close listing','reviewItem(false,'+i+',0)','outline'):'')+'</div></article>').join('')||'<p>No listings yet.</p>')+
 (staff?'':'<div class="between break panel"><h3>Applicants</h3><select aria-label="Filter applicants" id=appStage onchange="showPipeline(this.value)">'+opts(['All stages',...activeHiring,'Rejected'],'All stages')+'</select></div><input type=search id=appSearch placeholder="Search applicants by name or job" aria-label="Search applicants" oninput="showPipeline(document.getElementById(&quot;appStage&quot;).value)"><div id=pipeline></div>')+'</section>'
 if(!staff)showPipeline('All stages')
}
function postRole(){
 form('Post a part-time job',input('Job title','title','text','','maxlength=60')+'<label>Industry<select name=category>'+opts(cats.slice(1),cats[1])+'</select></label><label>City<select name=city>'+opts(cities.slice(1),'Nellore')+'</select></label>'+input('Neighbourhood','area','text','','maxlength=60')+input('Hourly pay in ₹','pay','number',125,'min=1 max=10000')+input('Minimum days per week','min','number',3,'min=2 max=7')+input('Start hour (0–23 IST)','start','number',17,'min=0 max=23')+input('End hour (1–24 IST)','end','number',22,'min=1 max=24')+'<label>Responsibilities<textarea required name=desc maxlength=600></textarea></label>','Submit for review',async d=>{
 const {f}=cloud,uid=user.uid,biz=(await f.getDoc(record('employers',uid))).data()
 if(d.end-d.start<3||d.end-d.start>8)throw Error('Shifts must be 3–8 hours.')
 await f.setDoc(record('publishedJobs',String(Date.now())),{title:d.title.trim(),company:biz.company,employer:uid,city:d.city,area:d.area.trim(),category:cats.indexOf(d.category),min:+d.min,pay:+d.pay,start:+d.start,end:+d.end,desc:d.desc.trim(),review:'Pending',open:false})
 modal.close();await desk()
 })
}
function reviewItem(org,i,yes){
 const row=(org?team:roles)[i],staff=page===4
 const review=org?(yes?'Approved':'Suspended'):yes?'Approved':staff?'Hidden':'Closed'
 if((org||staff)&&!db.isOwner)return
 if(staff&&!org&&yes&&row.employer===user.uid)return note('Another admin must review your own listings.')
 if(org&&yes&&row.id===user.uid)return note('You cannot approve your own business.')
 const checks=org&&yes?'<label><input required type=checkbox name=verified> I checked the branch and confirmed this recruiter through independently sourced business contact details.</label>':yes?'<label><input required type=checkbox name=verified> I verified pay, shift details and that no candidate fee is required.</label>':''
 form('Confirm change',checks+'<p>'+esc(row.title||row.company)+' → '+review+'</p>','Confirm',async()=>{
 await cloud.f.updateDoc(record(org?'employers':'publishedJobs',row.id),org?{review,checkedBy:user.uid,checkedAt:cloud.f.serverTimestamp()}:{review,open:!!yes})
 modal.close();await refresh()
 })
}
function showPipeline(stage){
 $('pipeline').innerHTML=pipelineRows.map((a,i)=>(stage!=='All stages'&&a.status!==stage)||!normal(a.name+' '+a.title).includes(normal($('appSearch').value||''))?'':'<article class="box stack"><div class="between break"><b>'+esc(a.name)+' · '+esc(a.title)+'</b><span class=badge>'+esc(a.status)+'</span></div><p>'+esc(a.email)+' · '+a.days.map(esc).join(', ')+'</p><p>'+esc(a.letter)+'</p><p>'+esc(a.meeting||'')+'</p><div class="row break">'+(a.attached?btn('Download PDF','applicantFile('+i+')','outline'):'')+(activeHiring.includes(a.status)?btn('Update stage','advance('+i+')','primary'):'')+(a.status==='Interview'?btn('Invite via Gmail','inviteApplicant('+i+')','outline'):'')+'</div></article>').join('')||'<p>No applicants at this stage.</p>'
}
async function applicantFile(i){
 const a=pipelineRows[i],snap=await cloud.f.getDoc(cloud.f.doc(a.ref,'files','resume'))
 if(!snap.exists()||user?.uid!==a.employer)return
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([snap.data().pdf.toUint8Array()],{type:'application/octet-stream'}))
 link.download='Application.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
function advance(i){
 const a=pipelineRows[i]
 form('Update application','<p>'+esc(a.name)+' · '+esc(a.title)+'</p><label>Stage<select name=status>'+opts(['Shortlisted','Interview','Offered','Rejected'],a.status)+'</select></label><label>Interview time in India<input type=datetime-local name=when></label><label>Location or meeting link<input name=place maxlength=220></label><small>Stage updates are visible to the applicant. Sending an invitation is a separate action.</small>','Save stage',async d=>{
 const meeting=d.status==='Interview'?d.when.replace('T',' ')+' IST · '+d.place.trim():''
 if(meeting&&(!d.place.trim()||!(Date.parse(d.when+':00+05:30')>Date.now())))throw Error('Enter a future interview time and location.')
 const {f,store}=cloud
 await f.runTransaction(store,async tx=>{
 const current=(await tx.get(a.ref)).data()
 if(!current.updated.isEqual(a.updated))throw Error('This application changed. Refresh first.')
 tx.update(a.ref,{status:d.status,meeting,updated:f.serverTimestamp()})
 })
 modal.close();await desk()
 })
}
function alertMatches(a,j){
 return !j.sample&&!j.closed&&(!a.category||a.category===j.category)&&(a.city==='All cities'||j.city===a.city)&&j.pay>=a.pay&&j.min<=a.maxdays&&(a.shift==='Any shift'||shiftName(j)===a.shift)&&normal(a.term).split(/\s+/).every(x=>normal([j.title,j.company,j.area,j.city,cats[j.category],j.desc,shiftName(j)].join(' ')).includes(x))
}
function alerts(){
 if(needsCandidate())return registerPage(alerts)
 if(!user)return login('Applicant',alerts)
 const a=db.alert,matched=a?db.jobs.filter(j=>alertMatches(a,j)):[]
 pop('My job alert','<div class=stack><p>Save your current search to see matching live jobs here on each visit. Sample roles are excluded.</p><strong>'+esc([q||'Any role',city,cats[cat],shift,money(pay)+'+/hr','up to '+maxdays+' days'].join(' · '))+'</strong>'+btn(a?'Replace saved alert':'Save this alert','setAlert(true)','primary')+(a?'<h3>'+matched.length+' matches</h3><small>'+esc([a.term||'Any role',a.city,cats[a.category],a.shift,money(a.pay)+'+/hr','up to '+a.maxdays+' days'].join(' · '))+'</small>'+matched.map(j=>btn(esc(j.title)+' · '+esc(j.company),'modal.close();details('+j.id+')','outline')).join('')+btn('Remove alert','setAlert(false)'):'')+'</div>')
}
async function setAlert(save){
 const ref=path('alerts','search')
 if(save)await cloud.f.setDoc(ref,{term:q,city,pay,category:cat,shift,maxdays})
 else await cloud.f.deleteDoc(ref)
 await refresh();alerts()
}
function toolsBar(){
 const n=db.alert?db.jobs.filter(j=>alertMatches(db.alert,j)).length:0
 return '<div id=scope>'+scopeButtons()+'</div><div class="row break portalTools">'+btn('For you','forYou()','outline')+btn('Recently viewed','recentJobs()','outline')+btn('Build resume','resumePreview()','outline')+btn('For employers','employer()','outline')+btn(ic('star')+' Job alert'+(n?' ('+n+')':''),'alerts()','outline')+(db.isOwner?btn('Admin','go(4)','outline'):'')+'</div>'
}
function testGmail(){if(db.isOwner&&user)mailPreview({email:user.email,employer:user.uid},'TEST - Mokha interview invitation','Mokha delivery test. This is not a real interview. No action is required.',true)}
function inviteApplicant(i){
 const a=pipelineRows[i]
 if(!a||a.practice||a.status!=='Interview'||!a.meeting||a.employer!==user.uid)return
 const subject='Interview invitation · '+a.title
 const body=['Hello '+a.name+',','',a.company+' invites you to interview for '+a.title+'.',a.meeting,'','Regards,',a.company].join('\n')
 mailPreview(a,subject,body,false)
}
function mailPreview(a,subject,body,test){
 pop('Review invitation','<div class=stack><small>From '+esc(user.email)+'<br>To '+esc(a.email)+'</small><b>'+esc(subject)+'</b><p style="white-space:pre-wrap">'+esc(body)+'</p><button id=sendInvitation class=primary>Send via Gmail</button><small id=sendState role=status>Google will ask for send permission. No inbox access is requested.</small></div>')
 const b=$('sendInvitation'),msg=$('sendState')
 b.onclick=async()=>{
 b.disabled=true
 try{
 const {auth,sdk}=firebaseSession,provider=new sdk.GoogleAuthProvider()
 provider.addScope('https://www.googleapis.com/auth/gmail.send')
 provider.setCustomParameters({login_hint:user.email})
 const result=await sdk.reauthenticateWithPopup(auth.currentUser,provider)
 const token=sdk.GoogleAuthProvider.credentialFromResult(result)?.accessToken
 if(!token||!modal.open||!b.isConnected||result.user.uid!==a.employer)throw Error()
 if(test){if(!db.isOwner||result.user.email!==a.email)throw Error()}else{
 const row=(await cloud.f.getDocFromServer(a.ref)).data()
 if(!row.updated.isEqual(a.updated)||row.status!=='Interview')throw Error()
 }
 const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({raw:rawMail(a.email,subject,body)})})
 if(!r.ok)throw Error()
 msg.textContent='Gmail accepted the invitation.';b.textContent='Sent'
 }catch{msg.textContent='Could not confirm delivery. Check Gmail Sent and your Google permissions before trying again.';b.disabled=false}
 }
}
