let sdk
async function loadGoogle(){
 if(!db.clientId)throw Error('Google sign-in is awaiting setup. You can browse jobs in the meantime.')
 if(!sdk)sdk=new Promise((resolve,reject)=>{
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.onload=()=>resolve(window.google)
 script.onerror=()=>{sdk=null;reject(Error('Could not reach Google. Try again in a browser.'))}
 document.head.append(script)
 })
 return sdk
}
async function authCall(op,data={}){
 const r=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 const v=await r.json();if(!r.ok)throw Error(v.error);return v
}
async function googleLogin(role,done){
 pop('Sign in with Google','<div class=stack><p>Use your Google account to continue as an '+role.toLowerCase()+'.</p><div id=gbutton></div><small id=gmessage>Connecting to Google…</small></div>')
 const msg=$('gmessage'),target=$('gbutton')
 try{
 const g=await loadGoogle(),{nonce}=await authCall('challenge')
 if(!modal.open||!target.isConnected)return
 g.accounts.id.initialize({client_id:db.clientId,nonce,auto_select:false,callback:async result=>{
  try{await authCall('authenticate',{credential:result.credential});await refresh();if(!db.isSigned)throw Error('Enable cookies and try again.');await login(role,done)}catch(e){msg.textContent=e.message}
 }})
 g.accounts.id.renderButton(target,{theme:'outline',size:'large',text:'continue_with'})
 msg.textContent='Only your account identity is used for sign-in. Gmail sending is optional.'
 }catch(e){msg.textContent=e.message}
}
async function signOut(){
 await authCall('signout');window.google?.accounts?.id?.disableAutoSelect()
 await logout()
}
function encode64(s){return btoa(Array.from(new TextEncoder().encode(s),x=>String.fromCharCode(x)).join(''))}
function rawMail(address,subject,body){
 if(!/^[^\s<>@,;]+@[^\s<>@,;]+$/.test(address))throw Error('Invalid recipient.')
 const mime=['To: '+address,'Subject: =?UTF-8?B?'+encode64(subject)+'?=','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encode64(body).match(/.{1,76}/g).join('\r\n')].join('\r\n')
 return encode64(mime).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
async function invite(i){
 const a=db.apps[i],j=job(a.job),m=a.meeting
 if(user?.role!=='Employer'||user.review!=='Approved'||a.status!=='Interview'||!m||j.hidden)return
 const subject='Mokha interview invitation',body=['Hello '+a.name+',','',j.company+' invites you to interview for '+j.title+'.','When: '+m.when.replace('T',' ')+' IST','Where: '+m.place,m.notes,'','Regards,',j.company].join('\n')
 const sender=user.email
 pop('Interview invitation','<div class=stack><small>From '+esc(sender)+'<br>To '+esc(a.user)+'</small><strong>'+subject+'</strong><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(body)+'</p><button class=primary disabled id=sendMail>Send with Gmail</button><small id=mailState>Google will request permission to send this invitation. No inbox access is needed.</small></div>')
 const b=$('sendMail'),msg=$('mailState')
 try{
 const g=await loadGoogle()
 const auth=g.accounts.oauth2.initTokenClient({client_id:db.clientId,scope:'openid email https://www.googleapis.com/auth/gmail.send',include_granted_scopes:false,login_hint:sender,
 error_callback:()=>{b.disabled=false;msg.textContent='Authorization cancelled. No message sent.'},
 callback:async token=>{
  if(!modal.open||!b.isConnected)return
  try{
   if(!token.access_token)throw Error('Gmail permission was not granted.')
   const headers={Authorization:'Bearer '+token.access_token}
   const identity=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers})
   const profile=await identity.json()
   if(!identity.ok||!profile.email_verified||profile.email?.toLowerCase()!==sender||profile.sub!==db.googleSubject)throw Error('Select your signed-in Google account.')
   await api('state')
   const current=db.apps.find(x=>x.id===a.id)
   if(!modal.open||!b.isConnected||user?.review!=='Approved'||current?.status!=='Interview'||JSON.stringify(current.meeting)!==JSON.stringify(m)||job(a.job).hidden)throw Error('Interview changed. Refresh and preview it again.')
   const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({raw:rawMail(a.user,subject,body)})})
   if(!r.ok)throw Error('Gmail declined the send. Check API access and permissions.')
   b.textContent='Sent';msg.textContent='Gmail accepted the invitation.'
  }catch(e){msg.textContent=e.message+' Check Sent before retrying.';b.disabled=false}
 }})
 b.disabled=false;b.onclick=()=>{b.disabled=true;auth.requestAccessToken()}
 }catch(e){msg.textContent=e.message}
}
