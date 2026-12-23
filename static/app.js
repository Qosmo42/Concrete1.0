'use strict';
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{
  const n=document.createElement(tag);
  if(txt!==undefined)n.textContent=txt;
  if(cls)n.className=cls;
  return n;
};
const stat=(n,label)=>{const box=el('div',undefined,'stat');box.append(el('strong',n),el('span',label));return box};
const pct=n=>typeof n==='number'?(n*100).toFixed(1)+'%':'Not available';
let current=null, busy=false;
function matrix(split){
  const table=el('table'), caption=el('caption','Confusion matrix: actual rows, predicted columns');
  const head=el('thead'), first=el('tr'); first.append(el('td'));
  for(const label of ['Pred. ham','Pred. spam']){const cell=el('th',label);cell.scope='col';first.append(cell)}
  head.append(first);const body=el('tbody');
  if(Array.isArray(split.confusion)){
    for(const [i,label] of ['Actual ham','Actual spam'].entries()){
      const row=el('tr'), name=el('th',label);name.scope='row';
      row.append(name,el('td',split.confusion[i]?.[0]??'—'),el('td',split.confusion[i]?.[1]??'—'));body.append(row)
    }
  }
  table.append(caption,head,body);return table;
}
function card(split,key,heading){
  const card=el('article',undefined,'split '+key);
  card.append(el('div',key==='random'?'BASELINE':'LEAKAGE CONTROL','eyebrow'),el('h3',heading));
  const count=el('strong',split.overlapGroups??'—');count.dataset.testid=key+'-overlap';
  const overlap=el('div',undefined,'overlap');
  overlap.append(count,el('span',' families cross the split'),el('small',(split.overlapTestRows??'—')+' test rows in crossing families'));
  const metrics=el('div',undefined,'metrics');
  metrics.append(stat(pct(split.accuracy),'Accuracy'),stat(pct(split.spamF1),'Spam F1'),stat(split.train??'—','Train rows'),stat(split.test??'—','Test rows'));
  card.append(overlap,metrics);
  if(split.trainLabels&&split.testLabels)card.append(el('p','Train: '+split.trainLabels.ham+' ham / '+split.trainLabels.spam+' spam · Test: '+split.testLabels.ham+' ham / '+split.testLabels.spam+' spam','balance'));
  card.append(matrix(split));
  return card;
}
function render(data,demo){
  current=data;
  $('source').textContent=(demo?'Synthetic demo':'Your CSV')+' · seed '+data.seed;
  const summary=el('div',undefined,'summary');
  summary.append(stat(data.dataset.rows,'Messages'),stat(data.dataset.groups,'Related families'),stat(data.dataset.conflictingGroups,'Families with conflicting labels'));
  const dupe=el('div',undefined,'comparison-grid');
  dupe.append(card(data.random,'random','Random split'),card(data.grouped,'grouped','Group-aware split'));
  $('comparison').replaceChildren(summary,dupe);
  if(Array.isArray(data.warnings)&&data.warnings.length){
    const warnings=el('ul',undefined,'notice');
    for(const msg of data.warnings) warnings.append(el('li',msg));
    $('comparison').append(warnings);
  }
  $('comparison').hidden=false;
  const evidence=$('evidence');
  const examples=Array.isArray(data.random.pairs)?data.random.pairs:[];
  evidence.replaceChildren(el('h3','What crossed the random split?'),el('p',examples.length?'These examples are direct text matches from opposite sides of the random split.':'No directly matching example pairs were returned for this split.'));
  if(examples.length){
    const list=el('ol',undefined,'evidence-list');
    for(const p of examples){
      const item=el('li');
      const sides=el('div',undefined,'pair');
      for(const [key,title] of [['train','Train'],['test','Test']]){
        const side=el('div');
        side.append(el('small',title+(p[key+'Row']?' · row '+p[key+'Row']:'')),el('p',p[key+'Text']));
        sides.append(side);
      }
      item.append(el('div',(p.match==='exact'?'Exact match':'Near match')+' · '+pct(p.similarity)+' similarity','pair-label'),sides);
      list.append(item);
    }
    evidence.append(list);
  }
  evidence.hidden=false;$('download').hidden=false;
  $('status').textContent=data.grouped.overlapGroups===0?'No detected duplicate family crosses the grouped split. A score change alone does not measure how much leakage influenced performance.':'Compare overlap counts and test composition before interpreting scores.';
}
async function run(demo){
  if(busy||!$('seed').reportValidity())return;
  const form=$('upload');if(!demo&&!form.reportValidity())return;
  busy=true; $('demo-run').disabled=true;$('analyze-run').disabled=true;
  $('form-status').textContent=demo?'':'Analyzing your CSV…';
  $('status').textContent=demo?'Running the synthetic demo…':'Analyzing your CSV…';
  try{
    const res=await fetch(demo?'/api/demo?seed='+$('seed').value:'/api/analyze',demo?{cache:'no-store'}:{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csv:$('csv-input').value,seed:Number($('seed').value)})
    });
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Analysis could not be completed.');
    render(data,demo);
    $('form-status').textContent=demo?'':'Analysis complete. See Split comparison above.';
    if(!demo) $('results').scrollIntoView({block:'start'});
  }catch(err){
    $('status').textContent=current?'The latest request failed. The previous audit is still shown.':err.message;
    if(!demo)$('form-status').textContent=err.message;
    if(demo&&current)$('status').textContent=err.message+' The previous audit is still shown.';
  }finally{busy=false;$('demo-run').disabled=false;$('analyze-run').disabled=false}
}
$('demo-run').addEventListener('click',()=>void run(true));
$('upload').addEventListener('submit',event=>{event.preventDefault();void run(false)});
$('download').addEventListener('click',()=>{if(!current)return;const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='splitlab-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
fetch('/api/config',{cache:'no-store'}).then(res=>res.ok?res.json():null).then(config=>{
  if(!config)return;
  if(Number.isInteger(config.maxSeed))$('seed').max=config.maxSeed;
  if(config.allowUploads===false){
    $('upload').hidden=true;
    $('custom').append(el('p','CSV analysis is disabled on this hosted instance. Try the synthetic demo, or run SplitLab locally to analyze a public or synthetic CSV.','notice'));
  }
}).catch(()=>{});
void run(true);
