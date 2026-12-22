// Lightweight DOM harness for the inline controller. Requires Node 20+.
const fs=require('node:fs'), assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const elements={}, url=process.argv[2]||'http://127.0.0.1:8000';
function element(){
 return {setAttribute(){},replaceChildren(){this.children=[]},style:{},classList:{toggle(){}},children:[],append(...nodes){this.children.push(...nodes)}}
}
global.document={
 getElementById:id=>elements[id]??=element(),
 querySelector:id=>elements[id]??=element(),
 querySelectorAll:()=>elements.nav.children,
 createElement:element
};
const realFetch=global.fetch;
global.fetch=(path,opts)=>realFetch(url+path,opts);
(async()=>{
 const html=await (await realFetch(url+'/')).text();
 await eval(html.split('<script>')[1].split('</script>')[0]);
 const labels=['Reject','Approve','Request information','Escalate','Reject','Approve','Request information','Reject','Reject','Approve','Reject'];
 for(const [i,label] of labels.entries()){
  elements.nav.children[i].onclick();
  for(let j=0;j<100 && elements.save.disabled;j++)await delay(10);
  assert.equal(elements.verdict.textContent,label);
  assert.ok(JSON.parse(elements.output.textContent).proof_certificate.verified)
  await elements.verify.onclick();assert.equal(elements.replay.textContent,'Replay matches');
 }
 await elements.suite.onclick();
 assert.match(elements.stats.textContent,/11.11 passed/);
 assert.equal(elements.rows.children.length,11);
 elements.nav.children[0].onclick();
 for(let j=0;j<100 && elements.save.disabled;j++)await delay(10);
 const fp=elements.fingerprint.textContent;
 for(const b of elements.tones.children){
  await b.onclick();assert.equal(elements.fingerprint.textContent,fp);assert.equal(elements.verdict.textContent,'Reject')
 }
 await elements.switches.children[2].onclick();assert.equal(elements.verdict.textContent,'Approve');
 elements.nav.children[6].onclick();
 for(let j=0;j<100 && elements.save.disabled;j++)await delay(10);
 const changed=JSON.parse(elements.packet.value);
 changed.records[0].facts.supervisor=true;
 elements.packet.value=JSON.stringify(changed);elements.packet.oninput();
 await elements.compare.onclick();assert.equal(elements.verdict.textContent,'Approve');
 assert.match(elements.reason.textContent,/Original decision was request info/);
 elements.sample.onclick();for(let j=0;j<100 && elements.save.disabled;j++)await delay(10);assert.equal(elements.verdict.textContent,"Escalate");
 elements.packet.value='{'; elements.packet.oninput(); await elements.run.onclick();
 assert.ok(elements.save.disabled);
 console.log('Eleven dashboard scenarios, four tones, suite, register switch, replay controls, offline prose and invalid JSON passed.');
})().catch(e=>{console.error(e); process.exitCode=1})
