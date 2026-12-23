let pendingLogin=null,joining=window.location?.hash==='#register',afterJoin=null,joinBusy=false
function needsCandidate(){return employerOnly&&user&&!profileOf()}
function cancelIncomplete(){
 if(!user&&firebaseSession?.auth.currentUser&&!joinBusy){
  accessVersion++
  firebaseSession.sdk.signOut(firebaseSession.auth).catch(()=>note('Unable to sign out. Please retry.'))
 }
}
function syncRegistration(){
 joining=window.location?.hash==='#register'
 if(!joining){afterJoin=null;cancelIncomplete()}
}
async function save(id){
 if(!user)return login('Applicant',()=>save(id))
 if(needsCandidate())return registerPage(()=>save(id))
 if(!job(id))return note('This job is unavailable.')
 await api('save',{id})
 if(selectedJob!==null)jobPage(selectedJob)
 else list()
 note(saved(job(id))?'Job saved':'Removed from saved jobs')
}
function registerPage(done){
 if(user&&profileOf())return go(5)
 modal.close();afterJoin=done;joining=true
 if(window.location&&window.location.hash!=='#register')window.history.pushState(null,'','#register')
 render();window.scrollTo(0,0)
}
function leaveRegistration(signIn=false){
 if(joinBusy)return
 const next=afterJoin
 joining=false;afterJoin=null
 if(!signIn)cancelIncomplete()
 if(window.location)window.history.replaceState(null,'',window.location.pathname+window.location.search+(selectedJob===null?'':'#job-'+selectedJob))
 render()
 if(signIn&&!user)return login('Applicant',next)
 if(signIn&&next)return next()
 if(signIn&&user)go(6)
}
function privateFields(p){
 return '<div class=pair><label>Work status<select name=experience>'+opts(['','Fresher','Experienced'],p.experience||'')+'</select></label>'+phoneField(p.mobile)+'</div>'
}
function phoneField(value=''){
 return '<label>Mobile number (optional)<input type=tel inputmode=numeric autocomplete=tel-national placeholder="10-digit Indian number" name=mobile maxlength=10 pattern="[6-9][0-9]{9}" value="'+esc(value)+'"></label>'
}
function privateValues(d,p){
 const mobile=(d.mobile??p.mobile??'').trim(),experience=d.experience??p.experience??''
 if(mobile&&!/^[6-9][0-9]{9}$/.test(mobile))throw Error('Enter a valid 10-digit mobile number.')
 if(!['','Fresher','Experienced'].includes(experience))throw Error('Choose your work status.')
 return {mobile,experience}
}
function drawRegistration(){
 const google=googleProfile(firebaseSession?.auth.currentUser)
 if(main.querySelector?.('#joinForm')){
  if(google)$('joinButton').textContent='Finish registration as '+google.email
  return
 }
 head.innerHTML='<button class=joinBrand onclick="leaveRegistration()">'+mokhaLogo()+'</button><div class=signupLine>Already registered? '+btn('Login','leaveRegistration(true)')+'</div>'
 if(google)head.innerHTML='<button class=joinBrand onclick="leaveRegistration()">'+mokhaLogo()+'</button><div class=signupLine>Google verified</div>'
 head.innerHTML+=btn('For employers','employer()','outline')
 const art='<svg viewBox="0 0 240 145" aria-hidden="true"><ellipse cx="120" cy="131" rx="104" ry="9" fill="#dfeaff"/><circle cx="119" cy="69" r="65" fill="#eaf1ff"/><g transform="rotate(-8 120 75)"><rect x="65" y="15" width="106" height="116" rx="12" fill="#3766e8"/><rect x="72" y="22" width="92" height="102" rx="8" fill="white"/><rect x="98" y="10" width="43" height="17" rx="6" fill="#142e67"/><circle cx="98" cy="52" r="14" fill="#bed3ff"/><circle cx="98" cy="49" r="5" fill="#3766e8"/><path d="M89 61q9-15 18 0" fill="#3766e8"/><path d="M122 46h25m-25 10h17M88 79h59M88 92h59M88 105h37" stroke="#a9bfe7" stroke-width="5" stroke-linecap="round"/></g><circle cx="173" cy="96" r="25" fill="#275be1"/><path d="m161 96 8 8 16-17" stroke="white" stroke-width="5" fill="none" stroke-linecap="round"/><path fill="#8cb8ff" d="m40 38 4 11 11 4-11 4-4 11-4-11-11-4 11-4zm153-24 4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/></svg>'
 const status=[['Fresher','Looking for my first job','star'],['Experienced','I have worked before','work']].map(([v,t,k])=>'<label><input type=radio required name=experience value="'+v+'"><span>'+ic(k)+'<b>'+v+'</b><small>'+t+'</small></span></label>').join('')
 const week=days.map(d=>'<label><input type=checkbox name="'+d+'"><span>'+d+'</span></label>').join('')
 main.innerHTML='<div class=joinLayout><aside>'+art+'<h2>With a free account</h2><ul><li>Find part-time shifts that fit your week</li><li>Save jobs and get alerts for new openings</li><li>Track applications and interviews</li></ul></aside><section><button class=joinBack onclick="leaveRegistration()">← Back to jobs</button><h1>Create your Mokha profile</h1><p>Find part-time work near you. Registration is free.</p><form id=joinForm>'+input('Full name','contact','text',google?.name||'','autocomplete=name maxlength=48 placeholder="Enter your full name"')+'<div class=joinPair>'+input('Date of birth','dob','date')+'<label>Preferred city<select name=city>'+opts(cities.slice(1),city==='All cities'?'Nellore':city)+'</select></label></div>'+phoneField()+'<fieldset><legend>Work status</legend><div class=joinTypes>'+status+'</div></fieldset><fieldset><legend>Available days <small>Choose at least two</small></legend><div class=joinDays>'+week+'</div></fieldset><div class=joinPair>'+input('Available from (IST)','start','time','16:00')+input('Until (IST)','end','time','22:00')+'</div><small>You can set different hours for each day in your profile.</small><p class=joinPrivacy>Google provides your email and profile photo. Your birth date and mobile number stay private. Registering does not submit an application.</p><div role=alert id=joinError></div><button type=submit id=joinButton disabled>Register with Google</button></form></section></div>'
 const form=$('joinForm'),button=$('joinButton'),error=$('joinError')
 form.onsubmit=submitRegistration
 startAuth().then(()=>{button.disabled=false;const known=googleProfile(firebaseSession?.auth.currentUser);if(known)button.textContent='Finish registration as '+known.email}).catch(e=>{error.textContent=e.message;button.disabled=false})
}
function registrationValues(d){
 verifyAge(d.dob)
 if(!d.contact.trim()||!d.experience)throw Error('Enter your name and select your work status.')
 privateValues(d,{})
 if(days.filter(day=>d[day]).length<2)throw Error('Select at least two available days.')
 if(!d.start||!d.end||d.start>=d.end)throw Error('End time must be later than start time.')
 const result={...d,college:'',skills:'',bio:''}
 days.forEach((day,i)=>{result['s'+i]=d.start;result['e'+i]=d.end})
 return result
}
async function submitRegistration(e){
 e.preventDefault()
 if(joinBusy)return
 const form=e.target,button=$('joinButton'),error=$('joinError')
 joinBusy=true;button.disabled=true;error.textContent=''
 try{
  const d=registrationValues(Object.fromEntries(new FormData(form)))
  if(!firebaseSession){await startAuth();throw Error('Google is ready. Select Register again.')}
  const {sdk,auth}=firebaseSession
  const identity=auth.currentUser||(await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider())).user
  if(!googleProfile(identity)){await sdk.signOut(auth);throw Error('Sign in with a verified Google account.')}
  if(!joining||auth.currentUser?.uid!==identity.uid||form!==$('joinForm'))return
  const snapshot=await cloud.f.getDocFromServer(record('candidates',identity.uid))
  if(!joining||auth.currentUser?.uid!==identity.uid||form!==$('joinForm'))return
  if(!snapshot.exists())await saveCandidate(d,{},identity.uid)
  if(auth.currentUser?.uid!==identity.uid||!joining)return
  employerOnly=false;verifiedUid=identity.uid
  await refresh()
  if(!joining||user?.uid!==identity.uid)return
  joinBusy=false
  note(snapshot.exists()?'Welcome back. Your existing profile was kept.':'Your profile is ready.')
  leaveRegistration(true)
 }catch(ex){
  error.textContent=ex.code==='auth/popup-closed-by-user'?'Google sign-in cancelled. Try again when ready.':ex.code==='auth/popup-blocked'?'Allow Google pop-ups and try again.':ex.code?'Could not finish registration. Check your connection and retry.':ex.message
 }finally{button.disabled=false;joinBusy=false}
}
