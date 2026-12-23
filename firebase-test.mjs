import './firebase-preview.mjs'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
const page=readFileSync('dist/firebase/index.html','utf8')
const styles=page.split('<style>')[1].split('</style>')[0]
assert.match(styles,/--mk-brand:#275be1/)
for(const [,key] of styles.matchAll(/var\((--mk-[a-z]+)\)/g))assert(styles.includes(key+':'),key)
for(const [,hex] of styles.matchAll(/(?:#|%23)([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)){
 const [r,g,b]=hex.match(/../g).map(pair=>parseInt(pair,16))
 assert(!(g>r&&g>b),'Unexpected green page colour '+hex)
}
const elements={},el=id=>elements[id]??={innerHTML:'',querySelectorAll(){return []},setAttribute(k,v){this[k]=v},showModal(){this.open=true},close(){this.open=false}}
const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
const context={URL,window:{addEventListener(){},scrollTo(){}},document:{addEventListener(){},getElementById:el,querySelector:el},localStorage:storage,sessionStorage:storage,setTimeout(){},clearTimeout(){},console}
const jobs = JSON.parse(readFileSync('catalog.json','utf8')).seed.map(job=>({...job,sample:true,closed:false,hidden:false,paused:false,owner:null}))
assert(jobs.length && jobs.every(j=>Number.isInteger(j.id)))
for(const [id,area] of [[0,'Gachibowli'],[1,'Jubilee Hills'],[2,'Banjara Hills'],[3,'Kondapur'],[5,'Madhapur']]){
 jobs.push({...jobs[id],id:jobs.length,city:'Hyderabad',area})
}

for(const [id,area,company] of [
 [0,'Magunta Layout','Coastal Bites'],[1,'Dargamitta','Penny Coffee'],
 [2,'Mini Bypass','Riverfront Inn'],[3,'Vedayapalem','Playfield Sports'],
 [5,'Stonehousepet','Pennar Events'],[4,'Trunk Road','Coastal Bites']
])jobs.push({...jobs[id],id:jobs.length,city:'Nellore',area,company})
assert(!page.includes('Coastal Bites'))
assert(page.includes('const sampleJobs=[]'))
const script=page.replace('const sampleJobs=[]',()=> 'const sampleJobs='+JSON.stringify(jobs)).split('<script>')[1].split('</script>')[0].replace('startAuth().catch(()=>{})','')
runInNewContext(script+'\nObject.assign(globalThis,{setup:s=>{firebaseSession=s;authReady=Promise.resolve()},current:()=>user})',context)
await context.refresh()
assert.match(el('jobs').innerHTML,/Crew Member/)
assert.match(el('head').innerHTML,/Companies/)
assert.match(el('head').innerHTML,/viewBox="0 0 235 56"/)
assert.doesNotMatch(el('main').innerHTML,/ages 18.23/i)
assert.match(el('head').innerHTML,/onclick="employer\(\)">Employers<\/button>.*Register/)
assert.match(el('cats').innerHTML,/6 roles/)
assert.match(el('roleHints').innerHTML,/Coastal Bites/)
assert.match(el('main').innerHTML,/Magunta Layout/)
assert.doesNotMatch(el('jobs').innerHTML,/Hinjewadi/)

assert.match(el('main').innerHTML,/Nellore/)
context.setScope(true)
assert.doesNotMatch(el('jobs').innerHTML,/Crew Member/)
context.setScope(false)
context.localSearch(2)
assert.match(el('jobs').innerHTML,/Riverfront Inn/)
assert.doesNotMatch(el('jobs').innerHTML,/Coastal Bites/)
context.companyPage(17)
assert.match(el('modal').innerHTML,/Pizza Maker/)
assert.doesNotMatch(el('modal').innerHTML,/Riverfront/)
context.salaries()
assert.match(el('modal').innerHTML,/No live pay/)
for(const [id,value] of [['rate',120],['length',4],['days',3]])Object.assign(el('calc'+id),{value,validity:{valid:true}})
context.estimate()
assert.match(el('earnings').textContent,/1,440/)
context.homeCity()
assert.match(el('jobs').innerHTML,/Magunta Layout/)
context.clearHistory()
context.directory()
assert.match(el('modal').innerHTML,/Taj Hotels/)
context.runSearch('barista','Pune')
assert.match(el('jobs').innerHTML,/Starbucks/)
assert.doesNotMatch(el('jobs').innerHTML,/Chennai/)
assert.match(el('chips').innerHTML,/Remove Pune/)
context.removeFilter(1)
assert.match(el('jobs').innerHTML,/Chennai/)
context.runSearch('nothingmatches','Delhi')
assert.match(el('jobs').innerHTML,/No matching jobs/)
context.chooseCompany(0)
assert.match(el('jobs').innerHTML,/Crew Member/)
assert.equal(context.searches().length,0)
context.clearHistory()
assert.equal(el('recent').innerHTML,'')
context.reset()
assert.doesNotMatch(el('main').innerHTML,/My availability/)
const auth={currentUser:null}
const person={uid:'abc',emailVerified:true,email:'one@example.com',providerData:[{providerId:'google.com',uid:'oauth1',displayName:'Asha Rao'}]}
const sdk={GoogleAuthProvider:class {},async signInWithPopup(){auth.currentUser=person;return {user:person}},async signOut(){auth.currentUser=null}}
context.setup({auth,sdk})
const read=code=>runInNewContext(code,context)
context.existingStore={store:'mock',f:{
 doc:(...parts)=>parts.join('/'),collection:()=>'',query:()=>'',limit:()=>0,where:()=>'',getDocs:async()=>({docs:[]}),
 getDocFromServer:async ref=>({exists:()=>ref==='mock/candidates/abc'}),
 getDoc:async()=>({exists:()=>false})
}}
read('cloud=existingStore')

for(const action of [()=>context.save(17),()=>context.go(1),()=>context.go(2),()=>context.go(5),()=>context.applyJob(17),context.recentJobs,context.alerts,context.forYou,context.resumePreview]){
 el('modal').innerHTML=''
 await action()
 assert.match(el('modal').innerHTML,/Register for free/)
 assert.equal(context.current(),null)
}
await context.employer()
assert.match(el('main').innerHTML,/Employer login/)
assert.match(el('main').innerHTML,/Register as employer/)
context.go(0)
assert.equal(store.has('sb-bookmarks'),false)
context.registerPage()
assert.match(el('main').innerHTML,/Create your Mokha profile/)
assert.match(el('main').innerHTML,/Experienced/)
context.leaveRegistration()
await context.save(17)
await el('googleContinue').onclick()
assert.equal(store.get('mokha:saved:abc'),'[17]')
await context.save(17)
context.runSearch('barista','Pune')
context.runSearch('Crew','Nellore')
context.repeatSearch(1)
assert.match(el('jobs').innerHTML,/Starbucks/)
context.reset()
assert.equal(context.current().name,'Asha Rao')
assert.equal(context.current().uid,'abc')
context.go(6)
assert.match(el('head').innerHTML,/onclick="employer\(\)">Employers<\/button>.*My home/)
assert.match(el('main').innerHTML,/Recommended jobs/)
assert.match(el('main').innerHTML,/Stay safe/)
context.allHomeJobs()
assert.match(el('modal').innerHTML,/Coastal Bites/)
context.go(0)
context.account()
assert.match(el('modal').innerHTML,/one@example.com/)
await context.save(1)
assert.equal(store.get('mokha:saved:abc'),'[1]')
context.details(0)
assert.match(el('main').innerHTML,/Similar jobs/)
assert.match(el('main').innerHTML,/Practice applying/)
context.applyJob(0)
assert.match(el('main').innerHTML,/Weekly availability/)
const writes=new Map()
const batch={set:(k,v)=>writes.set(k,v),delete:k=>writes.delete(k),update:(k,v)=>writes.set(k,{...writes.get(k),...v}),commit:async()=>{}}
context.mockStore={store:'mock',f:{doc:(...parts)=>parts.join('/'),writeBatch:()=>batch,serverTimestamp:()=>({toDate:()=>new Date()}),Bytes:{fromUint8Array:x=>x}}}
read('cloud=mockStore')
const dob=(new Date().getUTCFullYear()-20)+'-01-01'
const registration={contact:'Asha',dob,experience:'Fresher',city:'Nellore',mobile:'9876543210',Mon:true,Tue:true,start:'16:00',end:'22:00'}
assert.equal(context.registrationValues(registration).s0,'16:00')
assert.throws(()=>context.registrationValues({...registration,Mon:false}),/two/)
assert.throws(()=>context.registrationValues({...registration,mobile:'10'}),/mobile/)
assert.throws(()=>context.registrationValues({...registration,end:'15:00'}),/later/)
assert.throws(()=>context.registrationValues({...registration,dob:'2019-02-01'}),/18.23/)
const candidate={contact:'Asha',dob,city:'Pune',college:'ABC',bio:'Hello',skills:'Service',Mon:true,Tue:true,Wed:true,s0:'16:00',e0:'23:00',s1:'16:00',e1:'23:00',s2:'16:00',e2:'23:00',resume:{name:'test.pdf',size:6,arrayBuffer:async()=>Buffer.from('%PDF-1')}}
await assert.rejects(context.saveCandidate({...candidate,dob:'2019-01-01'},{}),/18–23/)
await assert.rejects(context.saveCandidate({...candidate,Tue:false,Wed:false},{}),/two days/)
await assert.rejects(context.pdfBytes({size:700000}),/640 KB/)
await assert.rejects(context.pdfBytes({size:5,arrayBuffer:async()=>Buffer.from('wrong')}),/valid PDF/)
await context.saveCandidate(candidate,{})
context.person=writes.get('mock/candidates/abc')
assert.equal(context.completion(context.person),100)
assert(writes.has('mock/candidates/abc/files/resume'))
read('db.profiles[user.email]=person')
context.resumePreview()
assert.match(el('modal').innerHTML,/Asha/)
assert(!el('modal').innerHTML.includes(dob))
context.forYou()
assert.match(el('modal').innerHTML,/Crew Member/)
assert.doesNotMatch(el('modal').innerHTML,/Nellore/)
context.recentJobs()
assert.match(el('modal').innerHTML,/Crew Member/)
context.details(0)
context.applyJob(0)
assert.match(el('modal').innerHTML,/private practice/)
const sample=read('job(0)')
await assert.rejects(context.submitJob(sample,context.person,['Mon','Tue'],'',false),/at least 3/)
await context.submitJob(sample,context.person,['Mon','Tue','Wed'],'',true)
context.applicationData=writes.get('mock/candidates/abc/submissions/0')
assert.equal(context.applicationData.attached,false)
assert.equal(context.applicationData.employer,'')
context.mockStore.f.getDoc=async ref=>({exists:()=>writes.has(ref),data:()=>writes.get(ref)})
const opening={...sample,id:1001,sample:false,employer:'example-employer'}
await context.submitJob(opening,context.person,['Mon','Tue','Wed'],'Available from Monday',true)
assert.equal(writes.get('mock/candidates/abc/submissions/1001').employer,'example-employer')
assert.equal(writes.get('mock/employers/example-employer/inbox/abc_1001').uid,'abc')
assert.equal([...writes.keys()].filter(k=>k.includes('/inbox/')).length,1)
const alert={term:'Crew',category:1,city:'Pune',shift:'Any shift',pay:100,maxdays:4}
assert(context.alertMatches(alert,opening))
assert(!context.alertMatches(alert,sample))
assert(!context.alertMatches({...alert,city:'Mumbai'},opening))
assert(writes.has('mock/candidates/abc/submissions/1001/files/resume'))
await context.submitJob({...opening,id:1002},context.person,['Mon','Tue','Wed'],'',false)
assert(!writes.has('mock/candidates/abc/submissions/1002/files/resume'))
read('db.apps=[applicationData]')
await assert.rejects(context.submitJob(sample,context.person,['Mon','Tue','Wed'],'',false),/Already applied/)
context.go(2)
assert.match(el('main').innerHTML,/Practice · private/)
context.changeEntry(0,false)
context.FormData=class extends Map{}
Object.assign(context.mockStore.f,{collection:()=>'',query:()=>'',limit:()=>0,where:()=>'',getDocs:async()=>({docs:[]}),getDoc:async()=>({exists:()=>false})})
await el('entry').onsubmit({preventDefault(){},target:null,submitter:{}})
assert.equal(writes.get('mock/candidates/abc/submissions/0').status,'Withdrawn')
context.mockStore.f.getDoc=async()=>({data:()=>undefined})
context.employer()
await context.desk()
assert.match(el('main').innerHTML,/Basic details/)
assert.match(el('main').innerHTML,/Individual \/ proprietor/)
assert.equal(el('companyPane').hidden,true)
context.businessStep(true)
assert.equal(el('basicPane').hidden,true)
context.businessStep(false)
assert.equal(el('companyPane').hidden,true)
const business={contact:'Demo User',mobile:'9876543210',kind:'Proprietor',company:'Example',city:'Nellore',area:'Central',site:'https://example.org/page'}
const newCompany=context.businessRecord(business,person.email)
assert.equal(newCompany.email,person.email)
assert.equal(newCompany.review,'Pending')
assert.equal(newCompany.site,'https://example.org')
assert.equal(context.businessRecord({...business,site:''},person.email).site,'')
assert.equal(context.businessRecord({...business,site:undefined},person.email).site,'')
assert.match(el('main').innerHTML,/Official website \(optional\)/)
assert.doesNotMatch(el('main').innerHTML,/<input[^>]*required[^>]*name=.?(site)\b/)
assert.throws(()=>context.businessRecord({...business,mobile:'123'},person.email),/mobile/)
assert.throws(()=>context.businessRecord({...business,site:'http://example.org'},person.email),/HTTPS/)
context.mockStore.f.getDoc=async()=>({data:()=>newCompany})
await context.desk()
assert.match(el('main').innerHTML,/under review/)
assert.doesNotMatch(el('head').innerHTML,/Administrator/)
read('db.isOwner=true;page=4')
const emptyResults=context.mockStore.f.getDocs
context.mockStore.f.getDocs=async()=>({docs:['Approved','Pending'].map((review,i)=>({id:String(2-i),data:()=>({...newCompany,company:review+' company',review,title:review+' role',pay:150,start:9,end:13})}))})
context.openAdmin()
assert.match(el('head').innerHTML,/Administrator/)
await context.admin()
assert.match(el('main').innerHTML,/Employer verification/)
assert.match(el('main').innerHTML,/Pending company.*Approve employer.*Approved company/s)
assert.match(el('main').innerHTML,/Pending role.*Approve and publish.*Approved role/s)
context.mockStore.f.getDocs=emptyResults
context.mockStore.f.getDoc=async()=>({data:()=>({review:'Approved',company:'Example'})})
read('page=3')
await context.desk()
assert.match(el('main').innerHTML,/Post a job/)
read("pipelineRows=[{name:'Arjun',title:'Cook',status:'Interview',days:['Wed']},{name:'Uma',title:'Cashier',status:'Applied',days:['Sun']}]")
el('appSearch').value='cash'
context.showPipeline('All stages')
assert.match(el('pipeline').innerHTML,/Uma/)
assert.doesNotMatch(el('pipeline').innerHTML,/Arjun/)
read("pipelineRows=[{employer:'abc',name:'Guest',email:'test@example.com',title:'Crew',meeting:'Tomorrow',status:'Interview',days:['Mon']}]")
context.inviteApplicant(0)
assert.match(el('modal').innerHTML,/Review invitation/)
assert.match(el('modal').innerHTML,/Send via Gmail/)

context.testGmail()
assert.match(el('modal').innerHTML,/TEST - Mokha interview invitation/)
assert.match(el('modal').innerHTML,/To one@example.com/)
Object.assign(context,{btoa,TextEncoder})
sdk.GoogleAuthProvider=class {
 addScope(scope){assert.equal(scope,'https://www.googleapis.com/auth/gmail.send')}
 setCustomParameters(){}
 static credentialFromResult(){return {accessToken:'mock'}}
}
sdk.reauthenticateWithPopup=async()=>({user:person})
let delivery=[]
context.fetch=async(url,options)=>{delivery.push([url,Buffer.from(JSON.parse(options.body).raw,'base64url').toString()]);return {ok:true}}
el('sendInvitation').isConnected=true
await el('sendInvitation').onclick()
assert.equal(delivery.length,1)
assert.match(delivery[0][1],/^To: one@example.com/)
context.testGmail()
sdk.reauthenticateWithPopup=async()=>({user:{...person,email:'other@example.com'}})
await el('sendInvitation').onclick()
assert.equal(delivery.length,1)
read('page=0')
read('cloud=null')
await context.signOut()
assert.equal(context.current(),null)
assert.equal(context.googleProfile({...person,emailVerified:false}),null)

read('cloud=mockStore')
context.mockStore.f.getDoc=context.mockStore.f.getDocFromServer=async ref=>({exists:()=>writes.has(ref),data:()=>writes.get(ref)})
context.FormData=class extends Map{constructor(){super(Object.entries(registration))}}
writes.delete('mock/candidates/abc')
await context.applyJob(17)
await el('googleContinue').onclick()
assert.equal(read('joining'),true)
assert.equal(context.current(),null)
assert.match(el('main').innerHTML,/Create your Mokha profile/)
assert.equal(writes.has('mock/candidates/abc'),false)
await el('joinForm').onsubmit({preventDefault(){},target:el('joinForm')})
assert.equal(el('joinError').textContent,'')
assert.equal(writes.get('mock/candidates/abc').experience,'Fresher')
assert.equal(writes.get('mock/candidates/abc').city,'Nellore')
assert.equal(writes.has('mock/candidates/abc/submissions/17'),false)
assert.equal(read('joining'),false)
assert.equal(context.current().uid,'abc')
await context.signOut()
writes.get('mock/candidates/abc').contact='Existing'
context.registerPage()
await el('joinForm').onsubmit({preventDefault(){},target:el('joinForm')})
assert.equal(writes.get('mock/candidates/abc').contact,'Existing')
await context.signOut()
await context.login()
await el('googleContinue').onclick()
assert.equal(read('joining'),false)
assert.match(el('main').innerHTML,/Recommended jobs/)
await context.signOut()
writes.delete('mock/candidates/abc')
auth.currentUser=person
await context.restoreAccess(person)
assert.equal(read('joining'),true)
assert.equal(context.current(),null)
context.leaveRegistration()
auth.currentUser=person
assert.equal(await context.resolveAccess(person,true),'employer')
await context.refresh()
context.go(6)
assert.equal(read('joining'),true)
context.leaveRegistration()
await context.signOut()
context.window.location={hash:'#employer',pathname:'/',search:''}
context.window.history={replaceState(){context.window.location.hash=''}}
await context.employerWelcome()
await el('googleContinue').onclick()
await context.desk()
assert.match(el('main').innerHTML,/Register your business/)
context.mockStore.f.setDoc=async (key,data)=>writes.set(key,data)
context.FormData=class extends Map{constructor(){super(Object.entries(business))}}
context.businessStep(true)
await el('businessForm').onsubmit({preventDefault(){},target:el('businessForm'),submitter:{}})
assert.equal(writes.get('mock/employers/abc').review,'Pending')
assert.equal(writes.get('mock/employers/abc').email,person.email)
assert.match(el('main').innerHTML,/under review/)
context.go(0)
await context.signOut()
sdk.signInWithPopup=async()=>{throw {code:'auth/popup-closed-by-user'}}
await context.login()
await el('googleContinue').onclick()
assert.match(el('authStatus').textContent,/cancelled/)
assert.equal(context.current(),null)
el('modal').close()
context.go(0)
let promptCount=0,config,cancelCount=0
context.window.google={accounts:{id:{initialize:o=>config=o,prompt:()=>promptCount++,cancel:()=>cancelCount++}}}
context.offerGoogle()
assert.equal(promptCount,0,'Do not prompt again after sign-out')
storage.removeItem('mokha:hideOneTap')
read('suggestionStarted=false')
context.window.location.hash='#employer'
context.offerGoogle()
context.window.location.hash='#register'
context.offerGoogle()
assert.equal(promptCount,0)
context.window.location.hash=''
context.offerGoogle()
context.offerGoogle()
assert.equal(promptCount,1)
assert.equal(config.auto_select,false)
sdk.GoogleAuthProvider.credential=value=>({value})
sdk.signInWithCredential=async(a,c)=>{assert.equal(c.value,'demo');auth.currentUser=person;return {user:person}}
context.window.history.pushState=()=>{context.window.location.hash='#register'}
writes.delete('mock/employers/abc')
writes.delete('mock/candidates/abc')
await config.callback({credential:'demo'})
assert.equal(read('joining'),true)
assert.equal(context.current(),null)
context.leaveRegistration()
await context.signOut()
writes.set('mock/candidates/abc',context.person)
storage.removeItem('mokha:hideOneTap')
read('suggestionStarted=false')
context.offerGoogle()
await config.callback({credential:'demo'})
assert.equal(context.current().uid,person.uid)
assert.match(el('main').innerHTML,/Recommended jobs/)
context.window.location.hash='#admin'
context.render()
assert.match(el('main').innerHTML,/does not have administrator access/)
writes.set('mock/private/admin',{owner:person.email})
assert.equal(await context.resolveAccess(person),'admin')
await context.refresh()
await context.admin()
assert.match(el('head').innerHTML,/Administrator/)
assert.match(el('main').innerHTML,/Administrator review/)
console.log('One Tap registration, returning users, route and sign-out tests passed')
console.log('Firebase preview and simulated sign-in, bookmarks, sign-out and cancellation passed')

assert.equal(read('db.rootAdmin'),true)
const mf=context.mockStore.f
mf.collection=(_,key)=>key
mf.collectionGroup=(_,key)=>key
mf.query=key=>key
mf.getDocsFromServer=async key=>({docs:[{id:'second',data:()=>({
 members:{email:'reviewer@example.com',name:'Asha',signedIn:true,seen:{toMillis:()=>Date.now()}},
 candidates:{contact:'Test candidate',week:{Mon:[540,750]},bio:'<script>'},
 submissions:{title:'Hiring assistant',company:'Real business',status:'Applied',days:['Thu']},
 reviewers:{email:'reviewer@example.com'}
})[key]}]})
for(const [i,match] of [[1,/Recently active/],[2,/09:00 - 12:30/],[3,/Hiring assistant/],[4,/Remove admin/]]){
 read('staffTab='+i)
 await context.admin()
 assert.match(el('records').innerHTML,match)
 assert.doesNotMatch(el('records').innerHTML,/<script>/)
}
writes.delete('mock/private/admin')
writes.set('mock/reviewers/abc',{email:person.email})
assert.equal(await context.staffLevel('abc'),1)
await context.refresh()
await context.admin()
assert.doesNotMatch(el('main').innerHTML,/switchStaff\(1\)/)
writes.delete('mock/reviewers/abc')
assert.equal(await context.staffLevel('abc'),0)
console.log('Owner directory, reviewer and revoked access checks passed')

const empty={...context,window:{location:{hash:'',pathname:'/'},scrollTo(){},addEventListener(){}},document:context.document}
runInNewContext(page.split('<script>')[1].split('</script>')[0].replace('startAuth().catch(()=>{})',''),empty)
await empty.refresh()
assert.match(el('jobs').innerHTML,/No matching jobs/)
assert.doesNotMatch(el('jobs').innerHTML,/Crew Member/)
empty.window.location.hash='#admin'
empty.render()
assert.match(el('main').innerHTML,/Administrator sign in/)
console.log('Empty production catalog and dedicated admin login passed')
