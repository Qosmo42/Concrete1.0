'use strict'
const $=id=>document.getElementById(id), value=id=>$(id).value, days=[...'一二三四五六日']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const time=n=>String(Math.floor(n%1440/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const mins=s=>s?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN
const shift=(s,n)=>new Date(Date.parse(s)+86400000*n).toISOString().slice(0,10)
const mon=s=>shift(s,-((new Date(s).getUTCDay()+6)%7))
let week,books={},edit=-1,rev=0,aiRev=0,rankRev=0,rank=null,maskRev=0
const tasks=()=>books[week]??(books[week]=[])
let dismiss
function showError(m){
 clearTimeout(dismiss);$('err').textContent=m;$('err').hidden=!m
 if(m)dismiss=setTimeout(()=>showError(''),6000)
}
$('err').onclick=()=>showError('')
async function api(route,body){
 const r=await fetch('/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!r.headers.get('Content-Type')?.includes('json'))throw Error('本機服務無法回應，請確認啟動視窗仍開著。')
 const o=await r.json()
 if(!r.ok)throw Error(o.error||'請檢查資料')
 return o
}
function sample(tricky=false){
 setSource(null,'mock')
 $('post').value=tricky?'河岸音樂交流會。低消一杯。夏日音樂社邀你來玩（主辦單位未公布）。'+shift(week,5)+' 17:00-19:00。':'晴空插畫課。'+shift(week,5).replaceAll('-','/')+' 14:00-16:00，晴空畫社主辦，報名費250元。聯絡人：測試甲。'
 $('published').value=week
 clearAI()
}
function clearAI(){
 aiRev++;$('analysis').hidden=true;$('checked').checked=false;$('evidence').replaceChildren()
 for(let id of ['title','when','start','end','fee','org'])$(id).value=''
 $('loading').textContent='本機 Qwen 讀取遮罩後的公告，約需數秒。'
 $('analyze').disabled=false
}
function clearRank(){rankRev++;rank=null;visible=[];$('cards').replaceChildren();$('search').disabled=false}
function changeWeek(s){
 week=s;checkWeek();$('speech').oninput()
 $('week').textContent=week==='2026-12-14'?'示範週 · 重新整理會重置':'本頁暫存 · 重新整理會重置'
 $('period').textContent=week.replaceAll('-','.')+' – '+shift(week,6).slice(5).replace('-','.')
 $('day').innerHTML=days.map((d,i)=>'<option>週'+d+' '+shift(week,i).slice(5)+'</option>').join('')
 refresh()
}
function renderWeek(rows){
 $('calendar').innerHTML=days.map((d,i)=>{
 const events=rows.filter(t=>Math.floor(t.start/1440)===i)
 return '<div class="day"><div>週'+d+'<small>'+shift(week,i).slice(5).replace('-','/')+'</small></div><div>'+
 (events.map(t=>'<div class="slot '+(t.event?'event':t.fixed?'fixed':'')+'"><small>'+time(t.start)+' – '+time(t.end)+'　'+(t.event?'活動':t.fixed?'固定':'彈性')+'</small><b>'+esc(t.name)+'</b>'+sourceLink(t)+'</div>').join('')||'<small>尚無安排</small>')+'</div></div>'
 }).join('')
}
async function masks(){
 const n=++maskRev
 const s=tasks().map(t=>t.name).join('\n')
 $('safe').textContent=''
 if(!s)return
 try{const o=await api('mask',{text:s,keywords:value('keywords')});if(n===maskRev)$('safe').textContent='週曆顯示內容\n'+o.text}catch(e){showError(e.message)}
}
function refresh(){
 rev++;showError('');$('decision').hidden=$('missing').hidden=true;$('missing').textContent=''
 $('solve').disabled=true;$('listWarning').hidden=true;lastRows=[]
 $('status').textContent='正在更新…'
 $('tasks').innerHTML=tasks().map((t,i)=>'<div class="entry"><div><b>'+esc(t.name)+'</b>'+sourceLink(t)+'<small>週'+days[Math.floor(t.from/1440)]+'　'+time(t.from)+'–'+time(t.to)+(t.fixed?' 固定':' 內安排 '+t.minutes+' 分鐘')+(t.urgent?' · 急迫':'')+'</small></div><button data-edit="'+i+'">編輯</button><button class="link" data-remove="'+i+'">移除</button></div>').join('')||'<p>先新增任務，或用 AI 讀一篇活動公告。</p>'
 masks()
 schedule(rev)
}
function insert(t){
 if(tasks().some(x=>x.name===t.name&&x.from===t.from))throw Error('這筆行程已加入。')
 const bad=checkTask(t)
 if(bad)throw Error(bad.message)
 tasks().push(t);section('home');refresh()
}
$('tasks').onclick=e=>{
 const {edit:i,remove:j}=e.target.dataset
 if(i!==undefined)openTask(+i)
 if(j!==undefined){tasks().splice(+j,1);refresh()}
}
function mode(){
 const fixed=$('kind').selectedIndex===1
 $('label').textContent=fixed?'開始':'最早開始';$('weight').hidden=$('due').hidden=fixed;$('to').disabled=fixed
}
function openTask(i,draft=null){
 edit=i
 const t=draft||tasks()[i]||{name:'',fixed:true,from:540,to:1080,priority:3,minutes:60}
 $('editorTitle').textContent=draft?'核對草稿':i<0?'新增行程':'編輯行程'
 $('editorHint').textContent=draft?'請核對原句，補齊空白欄位。'+draft.original:'固定行程按指定時間開始。彈性任務由系統選擇空檔。'
 $('name').value=t.name;$('kind').selectedIndex=+t.fixed;$('day').selectedIndex=draft?draft.day??-1:Math.floor(t.from/1440)
 $('from').value=draft&&t.from==null?'':time(t.from);$('duration').value=t.minutes??'';$('to').value=t.to==null?'':time(t.to)
 $('priority').value=t.priority;$('urgent').checked=!!t.urgent
 $('dialog').draft=draft;mode();$('dialog').showModal();inspect()
}
$('form').oninput=()=>{mode();inspect()}
$('kind').onchange=()=>{mode();inspect()}
$('add').onclick=()=>openTask(-1);$('cancel').onclick=()=>$('dialog').close()
$('form').onsubmit=e=>{
 e.preventDefault()
 const t=inspect()
 if(!t)return
 if(!t.name){$('problem').textContent='請填寫名稱';return}
 if(edit<0)tasks().push(t);else tasks()[edit]=t
 if($('dialog').draft)$('dialog').draft.button.remove()
 $('dialog').close();refresh()
}
$('dialog').onclose=()=>$('form').reset()
$('gap').innerHTML=[0,10,15,20,30,45,60,90,120].map(n=>'<option value="'+n+'">'+n+' 分鐘</option>').join('')
for(const id of ['gap','wake','bed'])$(id).oninput=refresh
$('keywords').oninput=()=>{$('speech').oninput();clearAI();clearRank();refresh()}
$('prev').onclick=()=>changeWeek(shift(week,-7));$('next').onclick=()=>changeWeek(shift(week,7))
$('today').onclick=()=>changeWeek(mon(new Date(Date.now()+28800000).toISOString().slice(0,10)))
function tab(paste){
 $('reader').hidden=!paste;$('explore').hidden=paste
 $('paste').setAttribute('aria-pressed',paste);$('find').setAttribute('aria-pressed',!paste)
}
$('paste').onclick=()=>tab(true);$('find').onclick=()=>{tab(false);if(!rank)browse('all')}
$('published').oninput=clearAI
$('post').oninput=()=>{showError('');
 if(current){current=null;context()}
 clearAI()
}
$('tricky').onclick=()=>sample(true)
$('newPost').onclick=()=>{
 setSource();clearAI();showError('')
 $('post').value=$('published').value=''
 $('post').focus()
}
$('analyze').onclick=async()=>{
 clearAI();showError('')
 if(!value('post').trim())return showError('請先貼上活動公告。')
 const info=context()
 if(value('url').trim()&&!info.url)return showError('請輸入以 https:// 或 http:// 開頭的完整網址，或將網址留空。')
 const n=aiRev
 $('analyze').disabled=true;$('loading').textContent='正在遮罩並由本機 Qwen 分析，請稍候…'
 try{
 const o=await api('analyze',{text:value('post'),published:value('published'),keywords:value('keywords')})
 if(n!==aiRev)return
 const v=o.values,m=/^(\d\d:\d\d)\s*[-–至~]\s*(\d\d:\d\d)$/.exec(v.time)
 $('loading').textContent=o.model+' ｜ '+o.seconds+' 秒 ｜ 生成 '+o.tokens+' tokens'
 $('evidence').innerHTML='<b>AI 摘要 · 待確認</b>'+esc(v.summary||'未提供')+'<p>遮罩後原文<br>'+esc(o.source)+'</p><small>模型原始欄位<br>'+[v.date,v.time,v.fee,v.organizer].map(x=>esc(x||'未知')).join(' ／ ')+'</small>'+o.alerts.map(x=>'<aside>'+esc(x)+'</aside>').join('')
 if(current?.date&&current.hours&&current.id.startsWith('LIVE')&&(v.date!==current.date||v.time!==current.hours)){
  $('evidence').innerHTML+='<aside>模型時段與活動卡不同，請查原公告。卡片時段為 '+esc(current.date)+' '+esc(current.hours)+'</aside>'
 }
 $('title').value=current?.title||o.source.split(/[。！\n]/)[0].slice(0,45)
 $('when').value=v.date;$('start').value=m?.[1]||'';$('end').value=m?.[2]||'';$('fee').value=o.prefill.fee;$('org').value=o.prefill.organizer
 const blocked=o.uncertain||!!current?.block
 if(current?.block)$('evidence').innerHTML+='<aside>'+esc(current.block.replace(/。$/,""))+'。請取得確定場次，更新公告文字後再分析。</aside>'
 $('reference').innerHTML=esc(info.label)+'　'+link(info.url,'開啟來源網頁')+(info.url?'<br>'+esc(new URL(info.url).hostname):'')
 $('checkText').textContent=info.kind==='mock'?'已對照模擬原文，確認時段與費用狀態':info.url?'已查閱來源網頁，確認場次、時段與費用狀態':'未附網址，已自行核對貼文中的時段與費用狀態'
 $('include').disabled=blocked
 checkWeek()
 $('include').textContent=blocked?'時段待查，暫不加入':'加入固定行程'
 $('analysis').hidden=false;if(!$('reader').hidden)$('evidence').scrollIntoView({block:'center'})
 }catch(e){if(n===aiRev){$('loading').textContent='未取得模型結果，請重試。';showError(e.message)}}
 finally{if(n===aiRev)$('analyze').disabled=false}
}
$('analysis').oninput=e=>{showError('');if(e.target.id!=='checked')$('checked').checked=false}
$('include').onclick=()=>{
 const date=value('when'),a=value('start'),b=value('end'),title=value('title').trim()
 if(!title||!date||!a||!b||a>=b)return showError('請核對活動名稱和當日完整時段。')
 if(mon(date)!==week){checkWeek();$('jump').focus();return showError('請按切換週次，分析結果會保留。')}
 if(!$('checked').checked)return showError('請對照原文並勾選確認。')
 const d=(Date.parse(date)-Date.parse(week))/60000
 try{insert({source:context(),name:title+' ／ '+(value('fee')||'費用未知')+' ／ '+(value('org')||'主辦待查'),fixed:true,from:d+mins(a),to:d+mins(b),minutes:mins(b)-mins(a),urgent:false,priority:1,event:true})}catch(e){showError(e.message)}
}
let visible=[]
function cards(){
 if(!rank)return
 visible=rank.items||($('fair').checked?rank.fair:rank.raw)
 for(const id of ['all','official','mock'])$(id).setAttribute('aria-pressed',id===rank.group)
 $('fair').closest('label').hidden=!!rank.items
 $('cards').innerHTML='<p>'+(rank.items?'瀏覽 '+visible.length+' 筆 · 可分析每一筆，時段未定時請先查證。':'前三名 · 分數代表語意相似度，不能證明資訊正確。')+'</p>'+visible.map((t,i)=>{
 const info=sourceOf(t)
 return '<article><small>'+esc(info.label)+(t.score!=null?'　相似度 '+t.score:'')+'　'+({small:'小型',large:'大型',unknown:'規模待查'})[t.organizer_scale]+'</small><b>'+esc(t.title)+'</b>'+esc(t.date.replace('/',' 至 '))+' '+esc(t.time||'時段待查')+'<p>'+esc(t.input_text)+'</p><div class="between">'+(info.url?link(info.url,'查看官方公告'):'<small>教學用，沒有外部網站</small>')+'<button data-index="'+i+'">交給 AI 分析</button></div></article>'
 }).join('')
}
function validUrl(raw){
 try{
  const u=new URL(raw)
  return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''
 }catch{return ''}
}
function link(url,label){
 const u=validUrl(url)
 return u?'<a target="_blank" rel="noopener noreferrer" href="'+esc(u)+'">'+label+' ↗</a>':''
}
function sourceOf(t){
 if(t.dataset)return {title:t.title,url:t.source_url,label:'文化部開放資料 · '+t.retrieved_date+' 取得',kind:'web',id:t.event_id}
 const official=!!t.source_url
 return {title:t.title,label:official?'官方摘要 · '+t.retrieved_date+' 擷取':(t.source_type==='simulated_nonofficial'?'模擬轉貼':'模擬活動')+' · '+t.event_id,
 url:t.source_url,kind:official?'web':'mock',id:t.event_id,
 block:(!t.time.includes('-')||t.date.includes('/')||t.source_type==='simulated_nonofficial')?t.annotation_notes||'缺少單一場次':'',date:t.date,hours:t.time}
}
function sourceLink(t){
 const s=t.source
 if(!s)return ''
 return '<small>'+esc(s.label)+' '+link(s.url,'查來源')+'</small>'
}
let current=null
function setSource(t=null,kind='personal'){
 current=t?sourceOf(t):null
 $('origin').value=current?.kind||kind
 $('url').value=current?.url||''
 context()
}
function context(){
 const mock=value('origin')==='mock'
 $('urlBox').hidden=mock
 const url=mock?'':validUrl(value('url').trim())
 const label=current?.label||(mock?'模擬活動':url?'使用者提供的連結':'自行貼入')
 $('context').innerHTML=esc(label)+' · '+(url?link(url,new URL(url).hostname)+'<br>AI 只讀下方文字，不會自動讀取網站。':mock?'無真實網站，請對照範例文字。':'沒有來源網址，請對照貼文，無法獨立查證。')
 return {label,url,kind:value('origin')}
}
$('origin').onchange=()=>{current=null;if(value('origin')==='mock')$('url').value='';context();clearAI()}
$('url').oninput=()=>{current=null;context();clearAI()}
function checkWeek(){
 const d=value('when')
 $('jump').hidden=!d||mon(d)===week
 if(!$('jump').hidden)$('jump').textContent='切換到 '+mon(d)+' 那週，保留分析'
}
$('when').oninput=checkWeek
$('jump').onclick=()=>{changeWeek(mon(value('when')));checkWeek();$('checked').checked=false}
$('cards').onclick=e=>{
 const i=e.target.dataset.index
 if(i===undefined)return
 const t=visible[i]
 section('notice');clearAI();setSource(t)
 $('post').value=t.input_text.startsWith(t.title)?t.input_text:t.title+'。'+t.input_text
 $('published').value=t.published_date
 $('post').scrollIntoView({block:'center'})
 $('analyze').click()
}
async function browse(group){
 clearRank();showError('')
 const n=rankRev
 $('cards').textContent='正在讀取活動…'
 try{
 const o=await api('catalog',{})
 if(n!==rankRev)return
 rank={group,items:o.items.filter(t=>group==='all'||(group==='official')===!!t.source_url)}
 cards()
 }catch(e){if(n===rankRev){clearRank();showError(e.message)}}
}
for(const id of ['all','official','mock'])$(id).onclick=()=>browse(id)
$('fair').onchange=cards
$('query').oninput=clearRank
$('query').onkeydown=e=>{if(e.key==='Enter')$('search').click()}
$('search').onclick=async()=>{
 clearRank();showError('')
 if(!value('query').trim())return showError('請輸入興趣，例如音樂市集。')
 const n=rankRev;$('search').disabled=true;$('cards').textContent='MiniLM 正在比對…'
 try{
 const o=await api('preview',{query:value('query'),keywords:value('keywords'),tasks:[],week})
 if(n===rankRev){rank=o;cards()}
 }catch(e){if(n===rankRev){clearRank();showError(e.message)}}
 finally{if(n===rankRev)$('search').disabled=false}
}
let lastRows=[]
function warn(text){
 for(const id of ['missing','listWarning']){
  $(id).hidden=!text;$(id).textContent=text
 }
 if(text&&$('list').hidden)showError(text)
}
async function schedule(n){
 renderWeek([])
 if(!tasks().length){$('status').textContent='這週還沒有安排。新增一筆行程就會自動排入。';return}
 try{
  if(!value('bed')||!value('wake'))throw Error('請填寫起床及就寢時間。')
  for(const [i,t] of tasks().entries()){
   const bad=checkTask(t,i)
   if(bad)throw Error(t.name+' '+bad.message)
  }
  const o=await api('plan',{week,tasks:tasks(),selected:[],keywords:value('keywords'),wake:value('wake'),bed:value('bed'),gap:value('gap')})
  if(n!==rev)return
  lastRows=o.rows;renderWeek(o.rows);warn(o.missing.length?'未排入 '+o.missing.join('、')+'。請調整截止時間或移除其他行程。':'')
  $('status').textContent='自動排程完成　'+o.rows.length+' / '+tasks().length+' 件 · 交通 '+value('gap')+' 分鐘'
  $('decision').hidden=!o.rows.length;$('solve').disabled=!o.rows.length
 }catch(e){if(n===rev){warn(e.message);$('status').textContent='設定衝突，請調整後再下載。'}}
}
$('solve').onclick=()=>exportWeek(lastRows)
$('yes').onclick=()=>{$('status').textContent='已確認，重新整理後會清空。可下載已排入的行程。';$('decision').hidden=true}
$('no').onclick=()=>{section('home');$('tasks').scrollIntoView()}
function section(id){
 for(const x of ['home','events','notice','quick'])$(x).setAttribute('aria-pressed',x===id)
 $('list').hidden=id!=='home'
 $('quickBox').hidden=id!=='quick'
 $('activity').hidden=!['events','notice'].includes(id)
 if(id==='events'||id==='notice')tab(id==='notice')
 if(id==='events'&&!rank)browse('all')
}
for(const id of ['home','events','notice','quick'])$(id).onclick=()=>section(id)
$('trySpeech').onclick=()=>{$('speech').value='週六上午十一點社團會議一小時；週日下午兩點到四點打球';$('speech').oninput()}
let parsing=0
$('speech').oninput=()=>{parsing++;$('progress').textContent='';$('drafts').replaceChildren();$('parse').disabled=false}
$('parse').onclick=async()=>{
 const n=++parsing
 $('progress').textContent='本機 Qwen 正在整理名稱，程式會核對時間…';$('parse').disabled=true;$('drafts').replaceChildren()
 try{
  const o=await api('quick',{text:value('speech'),keywords:value('keywords')})
  if(n!==parsing)return
  $('progress').textContent='逐筆點開確認後才會加入。若 AI 名稱無法核實，保留原句。'
  for(const r of o.rows){
   const button=document.createElement('button')
   button.textContent=(r.ai?'AI 草稿':'原句')+' · '+r.name+'　'+(r.day==null?'日期待填':'週'+days[r.day])+' '+(r.at==null?'起始待填':time(r.at))+' '+(r.minutes?r.minutes+' 分鐘':'時長待填')
   button.onclick=()=>openTask(-1,{button,day:r.day,original:r.source,name:r.name,fixed:r.fixed,from:r.at,to:r.due,minutes:r.minutes,priority:3})
   $('drafts').append(button)
  }
 }catch(e){if(n===parsing)$('progress').textContent=e.message}
 finally{if(n===parsing)$('parse').disabled=false}
}
$('sync').onclick=async()=>{
 clearRank();const n=rankRev;$('sync').disabled=true;$('cards').textContent='讀取文化部公開資料…'
 try{const o=await api('concerts',{});if(n===rankRev){rank={group:'sync',items:o.items};cards()}}
 catch(e){if(n===rankRev)$('cards').textContent=e.message}
 finally{$('sync').disabled=false}
}
function reset(example){
 section('home');$('speech').value='';$('speech').oninput();books={};clearAI();clearRank();setSource();$('post').value=$('query').value=$('keywords').value=$('published').value=''
 $('wake').value='07:00';$('bed').value='23:00';$('gap').value='30';$('fair').checked=true;tab(true)
 if(example){
 $('keywords').value='虛構大學';$('query').value='插畫'
 books['2026-12-14']=[{name:'家教 聯絡人：測試甲',from:7800,to:7890,minutes:90,fixed:true,urgent:false,priority:3},{name:'期末複習／虛構大學',from:7920,to:8220,minutes:90,fixed:false,urgent:true,priority:5}]
 changeWeek('2026-12-14');sample()
 }else changeWeek(week)
}
$('reset').onclick=()=>{if(confirm('要清空所有週次、公告與分析嗎？'))reset(false)}
$('example').onclick=()=>{if(confirm('將清除所有週次的自訂資料並載入範例。'))reset(true)}
reset(true)
