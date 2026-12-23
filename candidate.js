let fitOnly=false,selectedJob=null,returnPage=0,cloud=null,loadVersion=0
const profileOf=()=>db.profiles[user?.email]||null
const minutes=t=>+t.slice(0,2)*60+Number(t.slice(3))
const hhmm=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const fitDays=j=>days.filter(d=>{const v=profileOf()?.week[d];return v&&v[0]<=j.start*60&&v[1]>=j.end*60})
const fits=j=>profileOf()?.city===j.city&&fitDays(j).length>=j.min
const application=id=>db.apps.find(a=>a.job===id)
const path=(...parts)=>cloud.f.doc(cloud.store,'candidates',user.uid,...parts.map(String))
async function readPortal(target,uid){
 const {f,store}=cloud
 const opened=f.query(f.collection(store,'publishedJobs'),f.where('open','==',true),f.limit(100))
 const [jobs,profile,submissions]=await Promise.all([f.getDocs(opened),uid&&f.getDoc(path()),uid&&f.getDocs(f.collection(path(),'submissions'))])
 const live=jobs.docs.map(item=>({...item.data(),id:Number(item.id),sample:false,closed:false,hidden:false}))
  .filter(j=>Number.isSafeInteger(j.id)&&j.id>=1000&&j.company&&j.title&&j.employer&&Number.isInteger(j.pay)&&j.min>=2&&j.min<=7&&cats[j.category])
 target.jobs=[...live,...sampleJobs]
 if(profile?.exists())target.profiles[target.user.email]=profile.data()
 if(submissions)target.apps=submissions.docs.map(x=>x.data()).filter(a=>!a.practice||sampleJobs.length).sort((a,b)=>b.updated.toMillis()-a.updated.toMillis())
 if(uid)await settingsFor(target,uid)
}
function go(n){
 if(n===3&&!user)return employer()
 if(n>=1&&!user)return login('Applicant',()=>go(n))
 if([1,2,5,6].includes(n)&&needsCandidate())return registerPage(()=>go(n))
 if(window.location?.hash)window.history.replaceState(null,'',window.location.pathname+window.location.search)
 selectedJob=null;page=n;render();window.scrollTo(0,0)
}
function details(id){
 if(!job(id))return
 if(selectedJob===null)returnPage=page===6?6:page===1?1:0
 rememberJob(id)
 selectedJob=id
 if(window.location&&window.location.hash!=='#job-'+id)window.history.pushState(null,'','#job-'+id)
 render();window.scrollTo(0,0)
}
function readLink(){
 const found=/^#job-([0-9]+)$/.exec(window.location?.hash||'')
 selectedJob=found?Number(found[1]):null
 if(!found)page=returnPage
}
readLink()
window.addEventListener('popstate',()=>{syncRegistration();readLink();render()})
function recommendations(j){
 const score=k=>4*(j.category===k.category)+3*(j.city===k.city)+2*(shiftName(j)===shiftName(k))+Number(fits(k))
 return db.jobs.filter(k=>k.id!==j.id&&!k.closed).sort((a,b)=>score(b)-score(a)||b.pay-a.pay).slice(0,3)
}
function jobPage(id){
 const j=job(id)
 if(!j){main.innerHTML='<div class="box empty">This job is unavailable. '+btn('Browse jobs','go(0)','outline')+'</div>';return}
 const daily=j.pay*(j.end-j.start),a=application(id)
 const similar=recommendations(j).map(k=>'<button class=related onclick="details('+k.id+')">'+brand(k)+'<span><b>'+esc(k.title)+'</b><small>'+esc(k.company)+' · '+esc(k.city)+'</small><small>'+money(k.pay)+'/hr · '+(k.sample?'Sample job':'Open')+'</small></span></button>').join('')
 main.innerHTML='<div class="between panel">'+btn('← Back to '+(returnPage===6?'my home':returnPage?'saved jobs':'jobs'),'go(returnPage)','outline')+btn(ic('save')+(saved(j)?'Saved':'Save job'),'save('+id+')','outline')+'</div><div class=detailGrid><article class="box stack">'+company(j)+btn('Company profile','companyPage('+id+')','orgLink')+'<h1>'+esc(j.title)+'</h1><div>'+statusLabel(j)+' '+esc(cats[j.category])+'</div><div class=pricebox>'+[[j.pay,'per hour'],[daily,'per shift'],[daily*j.min,'per week at minimum days']].map(([n,t])=>'<div><b>'+money(n)+'</b><small>'+t+'</small></div>').join('')+'</div><h3>What you’ll do</h3><p>'+esc(brief(j))+'</p><h3>Shift and eligibility</h3><p>'+hours(j)+' IST · '+j.min+' or more days a week</p>'+(profileOf()?'<p>'+fitDays(j).length+' of your available days cover this shift.</p>':'')+'<div class=source>'+(j.sample?'Practice only. This example was created by Mokha. No application is sent to '+esc(j.company)+'.':'Review your details before sending. Never pay to apply.')+'</div>'+btn(a?'View application':j.sample?'Practice applying':'Apply now',a?'go(2)':'applyJob('+id+')','primary')+'</article><aside class="box stack"><h2>Similar jobs</h2>'+similar+'</aside></div>'
}
function completion(p){
 if(!p)return 0
 return Math.round(['contact','city','dob','college','skills','bio','resumeName','week'].filter(k=>p[k]).length*100/8)
}
function dashboard(){
 const p=profileOf()
 return '<div class="box between break"><div><strong>'+esc(p?.contact||user.name)+'</strong><p>Profile '+completion(p)+'% complete</p><progress value="'+completion(p)+'" max=100></progress></div>'+(p?btn('Build resume','resumePreview()','outline'):'')+btn(p?'Edit profile':'Build profile','go(5)','primary')+'</div>'
}
function profilePage(next){
 const p=profileOf()||{}
 main.innerHTML='<section class="box stack candidate"><div class=between><h2>My profile</h2>'+btn('Back',next!=null?'details('+next+')':'go(0)','outline')+'</div><p>'+esc(user.email)+' · '+completion(p)+'% complete</p><form id=profileForm class=stack>'+input('Full name','contact','text',p.contact||user.name,'maxlength=48')+'<div class=pair>'+input('Date of birth','dob','date',p.dob||'')+'<label>City<select name=city>'+opts(cities.slice(1),p.city||(city==='All cities'?'Nellore':city))+'</select></label></div>'+privateFields(p)+'<label>College or training<input name=college maxlength=80 value="'+esc(p.college)+'"></label><label>Skills<input name=skills maxlength=160 placeholder="Customer service, billing, food preparation" value="'+esc(p.skills)+'"></label><label>About me<textarea name=bio maxlength=400>'+esc(p.bio)+'</textarea></label><h3>Weekly availability</h3><small>Choose at least two days. Times are in India Standard Time.</small>'+days.map((day,i)=>{let v=p.week?.[day];return '<div class=slot><label><input name="'+day+'" type=checkbox '+(v?'checked':'')+'>'+day+'</label><input type=time aria-label="'+day+' start" name="s'+i+'" value="'+(v?hhmm(v[0]):'16:00')+'"><input type=time aria-label="'+day+' end" name="e'+i+'" value="'+(v?hhmm(v[1]):'22:00')+'"></div>'}).join('')+'<label>Résumé · optional PDF up to 640 KB<input type=file accept=".pdf,application/pdf" name=resume></label>'+(p.resumeName?'<div>'+btn('Download '+esc(p.resumeName),'downloadCV()','outline')+'<label><input type=checkbox name=remove> Remove saved résumé</label></div>':'')+'<small>Your profile is private. You choose whether to attach a résumé to each real application.</small><p role=alert class=error id=profileError></p><button class=primary>Save profile'+(next!=null?' and continue':'')+'</button></form></section>'
 $('profileForm').onsubmit=async e=>{
  e.preventDefault();const b=e.submitter;b.disabled=true
  try{
   const d=Object.fromEntries(new FormData(e.target))
   await saveCandidate(d,p)
   await refresh();note('Profile saved')
   if(next!=null){details(next);applyJob(next)}
  }catch(ex){if($('profileError'))$('profileError').textContent=ex.message}finally{b.disabled=false}
 }
}
function verifyAge(dob){
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10)
 const years=Number(today.slice(0,4))-Number(dob.slice(0,4))-Number(today.slice(5)<dob.slice(5))
 if(!Number.isFinite(Date.parse(dob))||new Date(dob).toISOString().slice(0,10)!==dob||!eligible(years))throw Error('Applicants must be 18–23 years old.')
}
async function pdfBytes(file){
 if(file.size>655360)throw Error('Choose a PDF up to 640 KB.')
 const bytes=new Uint8Array(await file.arrayBuffer())
 if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Choose a valid PDF résumé.')
 return bytes
}
async function saveCandidate(d,p,uid=user.uid){
 verifyAge(d.dob)
 const week={}
 days.forEach((day,i)=>{if(d[day]){
 const start=minutes(d['s'+i]),end=minutes(d['e'+i])
 if(!(start<end))throw Error('Check the hours for '+day+'.')
 week[day]=[start,end]
 }})
 if(!d.contact.trim()||Object.keys(week).length<2)throw Error('Add your name and select at least two days.')
 const {store,f}=cloud,batch=f.writeBatch(store),ref=record('candidates',uid),fileRef=record('candidates',uid,'files','resume')
 let resumeName=p.resumeName||''
 if(d.resume?.size){
  const pdf=f.Bytes.fromUint8Array(await pdfBytes(d.resume))
  batch.set(fileRef,{pdf});resumeName=d.resume.name.slice(0,120)
 }else if(d.remove){batch.delete(fileRef);resumeName=''}
 batch.set(ref,{...privateValues(d,p),contact:d.contact.trim(),dob:d.dob,city:d.city,college:d.college.trim(),skills:d.skills.trim(),bio:d.bio.trim(),week,resumeName})
 await batch.commit()
}
async function downloadCV(){
 const uid=user.uid,snap=await cloud.f.getDoc(path('files','resume'))
 if(user?.uid!==uid||!snap.exists())return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([snap.data().pdf.toUint8Array()],{type:'application/octet-stream'}))
 a.download='Mokha-resume.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function applyJob(id){
 const j=job(id)
 if(!j||j.closed)return note('This job is unavailable.')
 if(user&&j.employer===user.uid)return note('You cannot apply to your own listing.')
 if(!user)return login('Applicant',()=>applyJob(id))
 if(needsCandidate())return registerPage(()=>applyJob(id))
 if(application(id))return go(2)
 const p=profileOf()
 if(!p){go(5);return profilePage(id)}
 const matches=fitDays(j)
 if(matches.length<j.min){
  pop('Check your availability','<div class=stack><p>This role needs '+j.min+' days at '+hours(j)+'. Your profile covers '+matches.length+'.</p>'+btn('Edit availability','editFor('+id+')','primary')+'</div>');return
 }
 const uid=user.uid
 form(j.sample?'Practice application':'Apply to '+j.company,'<strong>'+esc(j.title)+'</strong><p>'+esc(p.contact)+' · '+esc(user.email)+'</p><small>Choose at least '+j.min+' days at '+hours(j)+' IST.</small><div class=days>'+matches.map(d=>'<label><input type=checkbox name=day checked value="'+d+'">'+d+'</label>').join('')+'</div><label>Message (optional)<textarea name=letter maxlength=300></textarea></label>'+(j.sample?'<p>This is a private practice entry. No employer receives it.</p>':'<p>Your name, email, selected days and message will be shared with '+esc(j.company)+'.</p>'+(p.resumeName?'<label><input type=checkbox name=attach> Attach my PDF résumé</label>':'')),j.sample?'Save practice application':'Send application',async(d,el)=>{
  if(user?.uid!==uid)throw Error('Sign in again.')
  const selected=new FormData(el).getAll('day')
  await submitJob(j,p,selected,d.letter,!!d.attach)
  modal.close();await refresh();go(2);note(j.sample?'Practice entry saved':'Application submitted')
 })
}
function editFor(id){modal.close();go(5);profilePage(id)}
async function submitJob(j,p,selected,letter,attached){
 verifyAge(p.dob)
 if(selected.length<j.min||new Set(selected).size!==selected.length||!selected.every(d=>fitDays(j).includes(d)))throw Error('Choose at least '+j.min+' available days.')
 if(application(j.id))throw Error('Already applied.')
 const {f,store}=cloud,batch=f.writeBatch(store),ref=path('submissions',j.id)
 const copy=path('submissions',j.id,'files','resume')
 const data={job:j.id,practice:!!j.sample,employer:j.sample?'':j.employer,title:j.title,company:j.company,name:p.contact,email:user.email,days:selected,letter:letter.trim(),attached:!j.sample&&attached,status:'Applied',created:f.serverTimestamp(),updated:f.serverTimestamp()}
 if(data.attached){
  const doc=await f.getDoc(path('files','resume'))
  if(!doc.exists())throw Error('Update your résumé before applying.')
  batch.set(copy,doc.data())
 }
 batch.set(ref,data)
 if(!j.sample)batch.set(record('employers',j.employer,'inbox',user.uid+'_'+j.id),{uid:user.uid,job:String(j.id)})
 await batch.commit()
}
function track(){
 if(!db.apps.some(a=>a.status===stageFilter))stageFilter=''
 if(!user)return go(0)
 main.innerHTML='<section class=candidate>'+dashboard()+stageMenu()+'<div class="between panel"><h2>Applications</h2>'+btn('Refresh','refresh()','outline')+'</div><div class=stack>'+ (db.apps.filter(a=>!stageFilter||a.status===stageFilter).map(a=>'<article class="box stack"><div class=between><span class=badge>'+(a.practice?'Practice · private':'Submitted to employer')+'</span><strong>'+esc(a.status)+'</strong></div><h3>'+esc(a.title)+' · '+esc(a.company)+'</h3><p>'+a.days.map(esc).join(', ')+(a.attached?' · Résumé attached':'')+'</p><small>Applied '+esc(a.created.toDate().toLocaleString('en-IN'))+' · Updated '+esc(a.updated.toDate().toLocaleString('en-IN'))+'</small><div class="row break">'+(job(a.job)?btn('View job','details('+a.job+')','outline'):'')+(['Applied','Interview','Shortlisted','Offered'].includes(a.status)?btn('Withdraw','changeEntry('+a.job+',false)'):'')+(a.practice?btn('Delete practice','changeEntry('+a.job+',true)'):'')+'</div></article>').join('')||'<div class="box empty"><h3>No applications yet</h3><p>Try applying to a sample role privately.</p>'+btn('Browse jobs','go(0)','primary')+'</div>')+'</div></section>'
}
function changeEntry(id,remove){
 const a=application(id)
 if(!a||remove&&!a.practice)return
 form(remove?'Remove practice entry?':'Withdraw application?','<p>'+esc(a.title)+' · '+esc(a.company)+'</p><p>'+(remove?'This removes the private entry. You can practice again.':'This closes your application and cannot be undone.')+'</p>',remove?'Remove entry':'Confirm withdrawal',async()=>{
 const {f,store}=cloud,batch=f.writeBatch(store),ref=path('submissions',id)
 if(remove)batch.delete(ref)
 else{
  batch.update(ref,{status:'Withdrawn',updated:f.serverTimestamp()})
  if(!a.practice)batch.delete(record('employers',a.employer,'inbox',user.uid+'_'+id))
  if(a.attached)batch.delete(path('submissions',id,'files','resume'))
 }
 await batch.commit();modal.close();await refresh()
 })
}
