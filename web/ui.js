'use strict';
const $ = id => document.getElementById(id);
const icons = {
  folder:'M3 7h18v13H3z M3 7V4h6l2 3',
  settings:'M4 7h8m6 0h2M4 17h2m6 0h8M18 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  file:'M5 3h9l5 5v13H5z M14 3v6h5M12 18v-6m-3 3 3-3 3 3',
  branch:'M6 4v12m0-2c1-6 12 1 12-7M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  globe:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M2 12h20M12 2c-6 6-6 14 0 20M12 2c6 6 6 14 0 20',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  shield:'M12 2 4 5v5q0 8 8 12 8-4 8-12V5z M9 12l2 2 4-5',
  save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-linecap','round');
  svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');
  const p=document.createElementNS(svg.namespaceURI,'path');
  p.setAttribute('d',icons[name]);
  svg.append(p);
  return svg;
}
document.querySelectorAll('[data-icon]').forEach(i=>i.replaceWith(icon(i.dataset.icon)));

// Exploded mechanical drawing for the wheel motif, at the display's pixel density.
function draw() {
  const canvas=$('drawing');
  const scale=window.devicePixelRatio || 1;
  const w=canvas.clientWidth, h=canvas.clientHeight;
  if(!w || !h) return;
  canvas.width=w*scale;
  canvas.height=h*scale;
  const pen=canvas.getContext('2d');
  pen.scale(scale,scale);
  for(let x=7;x<w;x+=14) for(let y=9;y<h-2;y+=14){
    pen.fillStyle='rgba(46,99,69,'+(0.24*Math.sin(x/w*Math.PI))+')';
    pen.fillRect(x,y,1.3,1.3);
  }
  const radius=Math.min(h*.385,w*.22);
  pen.translate(w*.56,h*.52);
  pen.rotate(-.32);
  function ring(x,r,stroke,thickness=1,fill='transparent') {
    pen.beginPath();
    pen.ellipse(x,0,r*.62,r,.0,0,2*Math.PI);
    pen.fillStyle=fill;
    pen.fill();
    pen.strokeStyle=stroke;
    pen.lineWidth=thickness;
    pen.stroke();
  }
  function line(x,y,x2,y2,stroke,width=1){
    pen.beginPath();
    pen.moveTo(x,y);
    pen.lineTo(x2,y2);
    pen.strokeStyle=stroke;
    pen.lineWidth=width;
    pen.stroke();
  }
  const green='#1b634e';
  const light='#70ac90';
  pen.setLineDash([4,5]);
  line(-2.12*radius,0,2*radius,0,light);
  for(let y of [-radius,radius]) line(-radius*1.35,y,radius*1.14,y,'#9cbead');
  ring(radius*.77,radius,light);
  ring(-radius*.94,radius,light);
  pen.setLineDash([]);
  for(let a=0;a<24;a++){
    const t=a*Math.PI/12;
    const x=radius*Math.cos(t)*.62,y=radius*Math.sin(t);
    line(x-radius*.95,y,x-radius*.95-x*.14,y*.86,light,.8);
  }
  ring(-radius*.95,radius*.85,light);
  ring(-radius*.95,radius*.24,green,1,'#d2e6d7');
  ring(-radius*.95,radius*.1,green,1,'#fff');
  for(let p=0;p<9;p++) ring(radius*(.30-.014*p),radius,green,1.4,'#abcbb7');
  ring(.18*radius,radius,green,1.1,'#e5f0e5');
  ring(.18*radius,radius*.88,green,1.4,'#f8faf6');
  for(let a=0;a<20;a++){
    const t=a*Math.PI/10;
    line(.18*radius,0,radius*(.18+.54*Math.cos(t)),.87*radius*Math.sin(t),green,.95);
  }
  ring(radius*.18,.27*radius,green,1.3,'#badcc7');
  ring(radius*.12,.22*radius,green,1.2,'#edf5ec');
  ring(radius*.12,.11*radius,green,1.4,green);
  ring(radius*1.03,radius*.34,green,1.3,'#deebdf');
  ring(radius*1.03,radius*.21,green,1,'#fff');
  ring(radius*1.03,radius*.12,green,1,'#f3b361');
}
new ResizeObserver(draw).observe($('drawing'));

const el=(tag,cls='',text='')=>{
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  node.textContent=text;
  return node;
};
function button(label, fn, classes='') {
  const b=el('button',classes,label);
  b.type='button';
  b.onclick=fn;
  return b;
}
function source(item) {
  const box=el('div','source');
  const a=el('a','',item.title+' ↗');
  const link=new URL(item.url);
  if(!['https:','http:'].includes(link.protocol)) return box;
  a.href=link.href;
  a.target='_blank';
  a.rel='noreferrer noopener';
  box.append(a,el('span','quiet',[link.hostname,item.date].filter(Boolean).join(' · ')));
  return box;
}
let toastTimer;
function toast(text) {
  const box=$('feedback');
  (document.querySelector('dialog[open]') || document.body).append(box);
  box.textContent=text;
  box.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>box.hidden=true,5400);
}
window.addEventListener('unhandledrejection',e=>toast(e.reason?.message || '操作未完成，请重试。'));
async function api(path,data,method) {
  const options={headers:{'X-Wheel':'local'}, method:method || (data===undefined?'GET':'POST')};
  if(data instanceof FormData) options.body=data;
  else if(data!==undefined){
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(data);
  }
  let response;
  try{ response=await fetch('/api/'+path,options); }
  catch{ throw Error('本机服务连接中断，请检查运行窗口。'); }
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw Error(typeof result.detail==='string'?result.detail:'请求未成功，请检查输入和长度。');
  return result;
}
let cfg, current, draftId='', timer, lastRun='', isRunning=false;
const kinds=['已有先例','可直接借用','值得验证','成本变化','新近可行','可改进'];
const fmt=s=>(s || '').replace('T',' ').slice(0,16);
const stages={plan:'项目拆解',query:'检索词生成',screen:'候选初筛',review:'原文终审'};
const official='https://api.deepseek.com';
function scope(){
  if($('width').value!=='custom')return {width:Number($('width').value),depth:10};
  return {width:$('groups').valueAsNumber,depth:$('depth').valueAsNumber};
}
function showBudget(){
  const {width,depth}=scope();
  const custom=$('width').value==='custom';
  $('tuning').hidden=!custom;
  const pages=width*8;
  const reads=Math.min(depth,pages);
  const calls=2+Math.ceil(pages/24)+Math.ceil(reads/10);
  const valid=!custom || ($('groups').validity.valid && $('depth').validity.valid);
  const note=valid
    ?'本轮最多搜索 '+width+' 组，返回 '+pages+' 条候选，精读和补读各最多 '+reads+' 份，调用模型最多 '+calls+' 次。'
    :'搜索组数填 4 到 64 的整数，精读上限填 1 到 60 的整数。';
  $('estimate').textContent=note;
  $('budget').textContent=note;
}
$('width').onchange=showBudget;
$('groups').oninput=showBudget;
$('depth').oninput=showBudget;
$('maximum').onclick=()=>{
  $('groups').value=64;
  $('depth').value=60;
  showBudget();
};
function refreshKey() {
  $('statusDot').classList.toggle('on',cfg.ready);
  $('keyInfo').textContent=cfg.temporary?'已设置临时密钥。':cfg.has_key?'已从环境变量或 .env 读取密钥。':'离线样例可直接查看，联网查重需要密钥。';
  $('forget').hidden=!cfg.temporary && !cfg.overridden;
  const hosts=items=>[...new Set(items.map(k=>new URL(cfg.routes[k].base).host))].join('、');
  const material=hosts(['plan','review']);
  const terms=hosts(['query','screen']);
  $('privacy').lastChild.textContent='材料发至 '+material+'，'+(terms===material?'':'技术方向发至 '+terms+'，')+'检索词交给 DeepSeek 联网查找。';
}
function updateProvider(){
  $('external').hidden=!Object.keys(stages).some(k=>$('source-'+k).value==='custom');
}
function editRoutes(routes){
  $('models').replaceChildren();
  for(const [stage,label] of Object.entries(stages)){
    const row=el('div','model-row');
    const provider=el('select');
    provider.id='source-'+stage;
    provider.setAttribute('aria-label',label+'服务');
    provider.add(new Option('DeepSeek','official'));
    provider.add(new Option('自定义接口','custom'));
    provider.value=routes[stage].base===official?'official':'custom';
    provider.onchange=updateProvider;
    const model=el('input');
    model.id='choice-'+stage;
    model.setAttribute('aria-label',label+'模型');
    model.setAttribute('list','suggestions');
    model.autocomplete='off';
    model.maxLength=160;
    model.placeholder='输入模型 ID';
    model.value=routes[stage].model;
    row.append(el('span','',label),provider,model);
    $('models').append(row);
  }
  updateProvider();
}
function setup() {
  editRoutes(cfg.routes);
  $('base').value=cfg.custom_base;
  $('customKey').placeholder=cfg.custom_ready?'已设置，留空沿用同一地址的密钥':'更换地址时请重新填写';
  showBudget();
  $('model').showModal();
  $('key').focus();
}
$('settings').onclick=setup;
$('model').onclose=()=>{ $('key').value=''; $('customKey').value=''; };
$('balanced').onclick=()=>{
  editRoutes(cfg.defaults);
  if(cfg.defaults.plan.base!==official)$('base').value=cfg.defaults.plan.base;
};
$('allPro').onclick=()=>{
  const pro={base:$('source-plan').value==='custom'?$('base').value:official,model:$('choice-plan').value};
  if(pro.base===official)pro.model='deepseek-v4-pro';
  editRoutes(Object.fromEntries(Object.keys(stages).map(stage=>[stage,pro])));
};
$('base').oninput=()=>{ $('customKey').value=''; };
$('save').onclick=async()=>{
  const settings={key:$('key').value,base:$('base').value,custom_key:$('customKey').value,stages:{}};
  for(const [stage,label] of Object.entries(stages)){
    const model=$('choice-'+stage).value.trim();
    if(!model)return toast('请填写'+label+'模型名称。');
    settings.stages[stage]={model,custom:$('source-'+stage).value==='custom'};
  }
  if($('external').hidden){settings.base='';settings.custom_key='';}
  Object.assign(cfg,await api('settings',settings));
  refreshKey();
  $('model').close();
  toast(cfg.ready?'模型设置已保存。':'配置已保存，联网查重前请填写 DeepSeek API Key。');
};
$('forget').onclick=async()=>{
  Object.assign(cfg,await api('settings',undefined,'DELETE'));
  refreshKey();
  $('model').close();
  toast('已清除临时设置，恢复启动时的配置。');
};
function editing(){
  const s=$('body').value;
  $('drafthead').hidden=!s && !$('projectName').value && !$('focus').value;
  $('body').classList.toggle('expanded',s.length>330);
  $('counter').textContent=s.length.toLocaleString('en-US')+' / 32,000';
}
function loadDraft(p={}){
  $('projectName').value=p.name || '';
  $('focus').value=p.focus || '';
  $('body').value=p.body || '';
  const width=p.width || 8;
  const depth=p.depth || 10;
  const preset=[4,8,12].includes(width) && depth===10;
  $('width').value=preset?String(width):'custom';
  $('groups').value=preset?24:width;
  $('depth').value=preset?20:depth;
  showBudget();
  $('local').checked=Boolean(p.local && cfg.digest.total);
  draftId=p.id && !p.demo?p.id:'';
  $('outcome').hidden=true;
  editing();
}
$('body').oninput=editing;
$('clear').onclick=()=>{ loadDraft(); $('body').focus(); };
$('home').onclick=()=>{ window.scrollTo({top:0,behavior:'smooth'}); $('body').focus({preventScroll:true}); };
$('pickFiles').onclick=()=>$('files').click();
$('pickFolder').onclick=()=>$('folder').click();
$('repo').onclick=()=>$('github').showModal();
function fillImported(result,name,total){
  loadDraft({name,body:result.body});
  const notes=['已摘取 '+result.included+' 份材料，可在下方编辑后再提交。'];
  if(total>result.included) notes.push('有 '+(total-result.included)+' 份未选取或未解析。');
  if(result.clipped) notes.push(result.clipped+' 份已节选。');
  if(result.partial_tree) notes.push('仓库目录信息不完整。');
  $('outcome').textContent=notes.join(' ');
  $('outcome').hidden=false;
}
$('getRepo').onclick=async()=>{
  $('getRepo').disabled=true;
  $('getRepo').textContent='读取公开材料中…';
  try {
    const result=await api('github',{url:$('link').value});
    $('github').close();
    fillImported(result,result.name,result.total);
  } finally {
    $('getRepo').disabled=false;
    $('getRepo').textContent='导入到输入框';
  }
};
function rank(file){
  const path=(file.webkitRelativePath || file.name).toLowerCase();
  if(/(^|\/)(\.|node_modules\/|build\/|dist\/|target\/|vendor\/|__pycache__\/|venv\/|env\/|coverage\/)/.test(path))return 100;
  if(/(^|[._/-])(credentials?|secrets?|tokens?|passwords?|env|private[-_]?key)([._-]|$)/.test(path))return 100;
  const n=file.name.toLowerCase();
  if(file.size>8388608 || n.includes('.min.') || n.endsWith('.d.ts'))return 100;
  if(/^readme\.(mdx?|rst|txt)$/.test(n))return 0;
  if(['pyproject.toml','package.json','requirements.txt','cargo.toml','go.mod'].includes(n))return 1;
  if(/\.(mdx?|txt|docx|pdf|rst)$/.test(n))return 3;
  if(!/\.(py|tsx?|jsx?|go|rs|java|kt|cpp|cs|c|h|swift|vue|svelte|rb|scala|sql|lua|dart)$/.test(n))return 100;
  if(/test|example/.test(path))return 4;
  return /main|app|core|runtime|index|engine|server/.test(n)?2:5;
}
async function importFiles(input){
  const files=Array.from(input.files);
  input.value='';
  if(!files.length)return;
  const eligible=files.filter(f=>rank(f)<100).sort((a,b)=>rank(a)-rank(b) || a.webkitRelativePath.length-b.webkitRelativePath.length);
  const form=new FormData();
  let size=0;
  for(const f of eligible.slice(0,20)){
    if(size+f.size>24*1024*1024)continue;
    form.append('files',f,f.webkitRelativePath || f.name);
    size+=f.size;
  }
  if(!form.has('files'))return toast('请选择小于 8 MB 的源码、README、TXT、PDF 或 DOCX。');
  const result=await api('import',form);
  const name=files[0].webkitRelativePath.split('/')[0] || files[0].name.replace(/\.[^.]+$/,'');
  fillImported(result,name,files.length);
}
for(const name of ['files','folder']) $(name).onchange=()=>importFiles($(name));
function stats(c){
  return '拆解与终审 '+c.pro+' 次 · 检索词与初筛 '+c.fast+' 次 · 搜索 '+c.search+' 次 · 补读 '+c.fetch+' 次 · 输入 '+c.input.toLocaleString()+' / 输出 '+c.output.toLocaleString()+' tokens';
}
function setRunning(value){
  isRunning=value;
  $('running').hidden=!value;
  for(const id of ['run','save','forget','pickFiles','pickFolder','getRepo','repo','clear','body','focus','projectName','width','local','groups','depth','maximum'])$(id).disabled=value;
}
$('run').onclick=async()=>{
  if($('body').value.trim().length<8){$('body').focus();return toast('先写几句话，或点样例报告的「用此项目」填入内容。');}
  if($('width').value==='custom' && (!$('groups').reportValidity() || !$('depth').reportValidity()))return;
  if(!cfg.ready)return setup();
  clearTimeout(timer);
  $('outcome').hidden=true;
  setRunning(true);
  try{
    const data=await api('start',{id:draftId,name:$('projectName').value,body:$('body').value,
      focus:$('focus').value,...scope(),local:$('local').checked});
    draftId=data.project;
    $('report').replaceChildren();
    await showProgress(data);
    $('running').scrollIntoView({block:'nearest'});
  }catch(err){setRunning(false);throw err;}
  finally {schedulePoll();}
};
$('stop').onclick=async()=>{
  $('stop').disabled=true;
  try {await showProgress(await api('stop',{}));}finally{$('stop').disabled=false;}
};
async function showProgress(s){
  if(s.state==='running'){
    setRunning(true);
    $('running').querySelector('progress').value=s.percent;
    $('step').textContent=s.message;
    $('live').replaceChildren(el('p','',s.name+' · '+(s.plan?.goal || '')));
    if(s.searches) $('live').append(el('p','hint',s.searches.map(q=>q.query).join(' / ')));
    if(s.calls) $('live').append(el('p','hint',stats(s.calls)));
  }else{
    if(isRunning)setRunning(false);
    if(s.run && lastRun!==s.run){
      lastRun=s.run;
      if(s.state==='failed'){
        $('outcome').hidden=false;
        $('outcome').textContent=s.message;
        toast(s.message);
      }else if(s.state==='done' && !s.automatic){
        await openProject(s.project,s.report,true);
      }else if(s.state==='done' && s.new_count){
        toast(s.name+' 有 '+s.new_count+' 条新证据，打开我的项目查看。');
      }
      await refreshProjects();
      await refreshDiscoveries();
    }
  }
}
function schedulePoll(){
  clearTimeout(timer);
  timer=setTimeout(poll,isRunning?1000:13000);
}
async function poll(){
  try {await showProgress(await api('progress'));}
  catch(err){if(isRunning) $('step').textContent=err.message;}
  finally {schedulePoll();}
}
function field(label,value,cls=''){
  const p=el('p',cls);
  p.append(el('strong','',label),value);
  return p;
}
function renderCard(f,example){
  const card=el('article','panel card');
  const caption=el('div','caption');
  caption.append(el('span','tag k'+kinds.indexOf(f.kind),f.kind),el('h3','',f.headline));
  card.append(caption,el('p','',f.overlap),field('仍需判断',f.gap),field('下一步',f.action,'action'),source(f));
  const details=el('details');
  details.append(el('summary','',example?'展开项目与来源原文':'展开双向引文 · 已匹配文字片段'));
  for(const [label,text] of [['项目原文',f.project_quote],['来源原文',f.quote]]){
    const q=el('blockquote');
    q.append(el('small','',label),text);
    details.append(q);
  }
  if(f.query)details.append(el('p','quiet','检索词　'+f.query));
  card.append(details);
  return card;
}
function renderPlan(plan){
  const panel=el('div','card panel');
  for(const t of plan.tracks){
    const row=el('div','entry');
    row.append(el('h4','',t.topic),el('blockquote','',t.anchor),field('中文',t.zh),field('English',t.en));
    panel.append(row);
  }
  if(plan.terms.length)panel.append(field('技术词',plan.terms.join(' · ')));
  return panel;
}
function renderLog(r){
  const area=el('div','card panel');
  const models=Object.entries(stages).map(([stage,label])=>{
    const backup=['plan','review'].includes(stage)?r.models.pro:r.models.fast;
    return label+' '+(r.models[stage] || backup);
  });
  area.append(el('h3','','检索记录'),el('p','quiet',models.join(' · ')),el('p','quiet',stats(r.calls)));
  for(const s of r.searches)area.append(field(s.channel,s.query+'　'+(s.error || s.count+' 条'),s.error?'warn':''));
  area.append(el('h3','','去重候选 · '+r.candidates.length));
  for(const c of r.candidates){
    const div=el('div','entry');
    const tag=c.read?'已送终审':c.error?'正文不可用 · '+c.error:'初筛线索';
    div.append(el('span','note',tag),source(c),el('p','quiet',c.snippet));
    area.append(div);
  }
  return area;
}
function renderLocal(r){
  const panel=el('div','card panel');
  const d=r.local;
  panel.append(el('p','quiet',d.warning || '只在本地做关键词匹配，按命中词排列。共 '+d.total.toLocaleString()+' 条，上次收录 '+d.last+'。'));
  if(!d.hits.length)panel.append(el('p','','没有补充线索。'));
  for(const hit of d.hits){
    const row=el('div','entry');
    row.append(source(hit),el('p','quiet',hit.tags.join(' · ')),el('p','',hit.snippet));
    panel.append(row);
  }
  return panel;
}
function exportReport(p,r){
  const lines=['# '+p.name,'',r.demo?'公开样例 · 人工核对':fmt(r.stamp),'',r.plan.goal,'','## 项目拆解',''];
  for(const t of r.plan.tracks) lines.push('### '+t.topic,'','> '+t.anchor,'',t.zh+' / '+t.en,'');
  for(const f of r.findings){
    lines.push('## '+f.kind+' · '+f.headline,'',f.overlap,'','**仍需判断**　'+f.gap,'','**下一步**　'+f.action,'',
      '> 项目　'+f.project_quote,'','> 来源　'+f.quote,'',f.title+'　<'+f.url+'>','');
  }
  if(!r.demo){
    lines.push('## 检索范围','',stats(r.calls),'',...r.warnings);
    for(const q of r.searches) lines.push('- '+q.channel+'　'+q.query+'　'+(q.error || q.count+' 项'));
  }
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([lines.join('\n').replaceAll('<script','&lt;script')],{type:'text/markdown;charset=utf-8'}));
  a.download='轮迹-'+p.name.replace(/[\\/:*?"<>|]/g,'_')+'.md';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function showResult(project,r,versions=[],version=0){
  current=project.id;
  const root=$('report');
  root.replaceChildren();
  for(const b of $('examples').children)b.classList.toggle('active',r.demo && b.dataset.id===current);
  const head=el('div','row report-head');
  head.append(el('h2','',project.name),el('span','note',r.demo?'公开样例 · 人工核对':fmt(r.stamp)));
  const options=el('div','options');
  if(versions.length>1){
    const select=el('select');
    select.setAttribute('aria-label','历史报告');
    for(const v of versions){
      const label=fmt(v.stamp)+(v.unread && v.id!==version?' · '+v.unread+' 条未读':'');
      select.add(new Option(label,v.id,false,v.id===version));
    }
    select.onchange=()=>openProject(project.id,select.value,false);
    options.append(select);
  }
  options.append(button(r.demo?'用此项目':'载入材料',()=>{
    if(isRunning)return;
    loadDraft(project);
    $('body').focus();
    window.scrollTo({top:0,behavior:'smooth'});
  },'btn'));
  if(!r.demo){
    const watch=button(project.watch?'关闭每日追踪':'开启每日追踪',async()=>{
      if(!project.watch && !cfg.ready)return setup();
      if(!project.watch && !confirm('运行期间每 24 小时提交已保存的材料，使用届时的模型设置，每轮最多搜索 '+project.width+' 组、精读 '+project.depth+' 份并产生费用。开启追踪？'))return;
      const result=await api('projects/'+project.id+'/watch',{enabled:!project.watch});
      project.watch=result.watch;
      watch.textContent=result.watch?'关闭每日追踪':'开启每日追踪';
      await refreshProjects();
    },'btn');
    options.append(watch);
  }
  const save=button('导出报告',()=>exportReport(project,r),'btn');
  save.prepend(icon('save'));
  options.append(save);
  head.append(options);
  root.append(head,el('p','kicker',r.plan.goal));
  if(!r.demo){
    root.append(el('p','hint',r.candidates.length+' 个去重页面 · '+r.read+' 份正文进入终审 · 新引文 '+r.new_count+' 条。文字匹配仅核对引文存在，结论请结合原文判断。'));
    for(const warning of r.warnings)root.append(el('div','warn',warning));
  }
  const tabs=el('div');
  tabs.id='tabs';
  const area=el('div');
  function tab(label,renderer){
    const b=button(label,()=>{
      for(const child of tabs.children)child.classList.toggle('active',child===b);
      area.replaceChildren(...renderer());
    });
    tabs.append(b);
  }
  const renderList=list=>list.length?list.map(f=>renderCard(f,r.demo)):[el('p','panel card','本轮没有通过双向引文核对的发现。可在检索记录里核对范围，或补充关键实现后再试。')];
  tab('重点发现 '+r.findings.length,()=>renderList(r.findings));
  if(!r.demo && versions.length>1)tab('新增 '+r.new_count,()=>r.new_count?renderList(r.findings.filter(f=>f.new)):[el('p','panel card','本轮没有新增引文。')]);
  tab('项目拆解',()=>[renderPlan(r.plan)]);
  if(!r.demo)tab('检索记录',()=>[renderLog(r)]);
  if(r.local)tab('本地补充',()=>[renderLocal(r)]);
  root.append(tabs,area);
  tabs.firstChild.click();
}
function sample(p){
  const demo={...p,demo:true};
  showResult(demo,demo);
}
async function openProject(id,version=0,scroll=true){
  const r=await api('projects/'+id+'?report='+version);
  $('drawer').close();
  if(!r.report){
    if(!isRunning)loadDraft(r.project);
    $('outcome').hidden=false;
    $('outcome').textContent=r.project.error || '项目已载入';
    window.scrollTo(0,0);
    return;
  }
  showResult(r.project,r.report,r.versions,r.current);
  if(scroll)$('report').scrollIntoView({block:'start',behavior:'smooth'});
  if(r.versions.some(v=>v.id===r.current && v.unread)){
    await api('projects/'+id+'/seen?report='+r.current,{});
    await refreshProjects();
  }
}
async function refreshProjects(){
  const projects=await api('projects');
  const total=projects.reduce((n,p)=>n+p.unread,0);
  $('unread').hidden=!total;
  $('unread').textContent=total;
  const list=$('archives');
  list.replaceChildren();
  if(!projects.length)list.append(el('p','entry','第一次联网查重后，项目会出现在这里。'));
  for(const p of projects){
    const entry=el('div','entry');
    const row=el('div','row');
    row.append(button(p.name,()=>openProject(p.id)),button('删除',async()=>{
      if(!confirm('删除「'+p.name+'」及本地检查记录？'))return;
      await api('projects/'+p.id,undefined,'DELETE');
      if(draftId===p.id)loadDraft();
      if(current===p.id)sample(cfg.examples[0]);
      await refreshProjects();
      await refreshDiscoveries();
    },'right danger'));
    entry.append(row,el('div','quiet',[fmt(p.last_attempt),p.total+' 份报告',p.watch?'追踪中':'',p.unread?p.unread+' 条新证据':'',p.error].filter(Boolean).join(' · ')));
    list.append(entry);
  }
}
$('history').onclick=async()=>{await refreshProjects();$('drawer').showModal();};
async function init(){
  cfg=await api('config');
  refreshKey();
  if(cfg.digest.total){
    $('digestLabel').hidden=false;
    $('digestLabel').append(' · '+cfg.digest.total.toLocaleString('en-US')+' 条');
  }
  for(const p of cfg.examples){
    const b=button(p.name,()=>sample(p));
    b.dataset.id=p.id;
    $('examples').append(b);
  }
  sample(cfg.examples[0]);
  await refreshProjects();
  poll();
}
init();

const discoveryDialog = $('discoveries');
const discoveryList = $('discoveryResults');
const discoveryLimit = 12;
let discoveryOffset = 0;
let discoveryVersion = 0;
let discoveryTimer;

function discoveryEntry(item) {
  const entry = el('article', 'entry');
  const top = el('div', 'row');
  const status = item.verified ? el('span', 'tag k1', '引文已核验') : el('span', 'note', '候选来源');
  top.append(status, el('span', 'quiet', item.channel), el('span', 'quiet right', '最近收录 ' + fmt(item.last_seen)));
  entry.append(top, source(item));
  if (item.snippet) entry.append(el('p', '', item.snippet));
  const bottom = el('div', 'row');
  const timeline = item.hits > 1 ? '首次收录 ' + fmt(item.first_seen) + ' · 共 ' + item.hits + ' 次' : '收录 1 次';
  const link = button('查看报告 · ' + item.name, () => {
    discoveryDialog.close();
    return openProject(item.project, item.report);
  }, 'right');
  bottom.append(el('span', 'quiet', timeline), link);
  entry.append(bottom);
  return entry;
}

async function refreshDiscoveries() {
  if (!discoveryDialog.open) return;
  clearTimeout(discoveryTimer);
  const version = ++discoveryVersion;
  const q = $('discoveryQuery').value.trim();
  const verified = $('discoveryVerified').checked;
  const params = new URLSearchParams({q, verified, offset: discoveryOffset, limit: discoveryLimit});
  $('discoveryCount').textContent = '正在读取本机记录…';
  $('discoveryPrev').disabled = $('discoveryNext').disabled = true;
  try {
    const {total, items} = await api('discoveries?' + params);
    if (!discoveryDialog.open || version !== discoveryVersion) return;
    if (discoveryOffset && discoveryOffset >= total) {
      discoveryOffset = Math.max(0, Math.ceil(total / discoveryLimit) - 1) * discoveryLimit;
      return refreshDiscoveries();
    }
    $('discoveryCount').textContent = '本机 · ' + total.toLocaleString() + ' 个来源';
    $('discoveryPages').hidden = total <= discoveryLimit;
    $('discoveryPrev').disabled = discoveryOffset === 0;
    $('discoveryNext').disabled = discoveryOffset + items.length >= total;
    $('discoveryPage').textContent = (discoveryOffset / discoveryLimit + 1) + ' / ' + Math.ceil(total / discoveryLimit);
    discoveryList.replaceChildren(...items.map(discoveryEntry));
    if (!total) {
      const message = q || verified ? '没有匹配的来源。试试其他关键词或取消筛选。'
        : '完成一次联网查重后，找到的网页会保存在这台电脑上。以后每次查重和每日追踪都会自动更新这里的记录。';
      discoveryList.append(el('p', 'discovery-empty', message));
    }
  } catch (error) {
    if (!discoveryDialog.open || version !== discoveryVersion) return;
    $('discoveryCount').textContent = '读取失败';
    $('discoveryPages').hidden = true;
    discoveryList.replaceChildren(el('p', 'warn', error.message), button('重新加载', refreshDiscoveries));
  }
}

function discoveryPage(offset) {
  discoveryOffset = offset;
  discoveryList.scrollTop = 0;
  return refreshDiscoveries();
}
$('discover').onclick = () => {
  discoveryList.replaceChildren();
  $('discoveryPages').hidden = true;
  discoveryDialog.showModal();
  refreshDiscoveries();
};
discoveryDialog.onclose = () => {
  clearTimeout(discoveryTimer);
  discoveryVersion++;
};
$('discoveryQuery').oninput = () => {
  clearTimeout(discoveryTimer);
  discoveryVersion++;
  discoveryOffset = 0;
  $('discoveryPages').hidden = true;
  discoveryTimer = setTimeout(() => discoveryPage(0), 200);
};
$('discoveryVerified').onchange = () => discoveryPage(0);
$('discoveryPrev').onclick = () => discoveryPage(discoveryOffset - discoveryLimit);
$('discoveryNext').onclick = () => discoveryPage(discoveryOffset + discoveryLimit);
