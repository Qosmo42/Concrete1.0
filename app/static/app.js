"use strict";
const $=id=>document.getElementById(id);
const state={docs:[],selected:new Set(),latest:null,tab:"sources",busy:false,uploading:false,toastTimer:null};
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const clear=el=>el.replaceChildren();
async function api(path,options={}){
  const r=await fetch(path,options);
  if(!r.ok){let d;try{d=await r.json()}catch{};throw Error(typeof d?.detail==="string"?d.detail:"Request failed ("+r.status+").");}
  return r.json();
}
function toast(message){clearTimeout(state.toastTimer);$("toast").textContent=message;$("toast").hidden=false;state.toastTimer=setTimeout(()=>$("toast").hidden=true,4300);}
function formatSize(size){return size<1024?size+" B":size<1024*1024?(size/1024).toFixed(1)+" KB":(size/(1024*1024)).toFixed(1)+" MB";}
function scope(){const n=state.selected.size;$("scope").classList.toggle("has-files",n>0);$("scope").replaceChildren(node("span","","scope-dot"),document.createTextNode(n? n+" document"+(n===1?"":"s")+" selected · "+$("strategy").selectedOptions[0].textContent:"No files selected"));$("send").disabled=state.busy||state.uploading||!n||!$("question").value.trim();}
function renderDocs(){
  const list=$("document-list");clear(list);$("doc-count").textContent=state.docs.length;$("select-all").textContent=state.docs.length&&state.selected.size===state.docs.length?"Clear selection":"Select all";
  if(!state.docs.length)list.append(node("p","No documents yet. Add a file to get started.","empty-mini"));
  for(const doc of state.docs){
    const item=node("div",undefined,"doc"+(state.selected.has(doc.id)?" selected":""));
    const checkbox=node("input");checkbox.type="checkbox";checkbox.checked=state.selected.has(doc.id);checkbox.setAttribute("aria-label","Select "+doc.name);
    checkbox.addEventListener("change",()=>{checkbox.checked?state.selected.add(doc.id):state.selected.delete(doc.id);renderDocs()});
    const type=node("span",doc.name.split(".").pop().toUpperCase().slice(0,4),"file-type");
    const name=node("button",undefined,"doc-name");name.type="button";name.title="Inspect "+doc.name;name.append(node("span",doc.name,"name"),node("small",doc.chunks+" chunks · "+formatSize(doc.size)));name.addEventListener("click",()=>browseDocument(doc));
    const remove=node("button","×","icon-button");remove.setAttribute("aria-label","Delete "+doc.name);remove.addEventListener("click",async()=>{if(!confirm("Delete "+doc.name+" from your workspace?"))return;try{const result=await api("/api/documents/"+encodeURIComponent(doc.id),{method:"DELETE"});state.selected.delete(doc.id);state.latest=null;renderEvidence();await refreshDocs(false);toast(result.remote_deleted?"Document deleted.":"Local document deleted; remote vector cleanup must be retried by the administrator.");}catch(e){toast(e.message)}});
    item.append(checkbox,type,name,remove);list.append(item);
  }scope();
}
async function refreshDocs(selectNew=true){const r=await api("/api/documents");const old=new Set(state.docs.map(d=>d.id));state.docs=r.documents;state.selected=new Set([...state.selected].filter(id=>state.docs.some(d=>d.id===id)));if(selectNew)for(const d of state.docs)if(!old.has(d.id))state.selected.add(d.id);renderDocs();}
async function upload(files){
  if(state.uploading||state.busy)return;state.uploading=true;scope();$("demo").disabled=true;
  let success=0,errors=[],fallbacks=[];
  try{
    for(const file of files){
      $("upload-status").textContent="Parsing & indexing "+file.name+"…";
      const form=new FormData();form.append("file",file);
      try{const data=await api("/api/documents",{method:"POST",body:form});state.selected.add(data.document.id);success++;if(data.embedding_fallback)fallbacks.push(file.name);$("upload-status").textContent=data.duplicate?"Already indexed: "+file.name:"Indexed "+file.name+" · "+data.elapsed_ms+" ms";}catch(e){errors.push(file.name+": "+e.message)}
    }
    await refreshDocs();
    if(errors.length)$("upload-status").textContent=errors.join(" · ");else if(success>1)$("upload-status").textContent=success+" files ready to question.";
    if(fallbacks.length)$("upload-status").textContent+=" · Local lexical index used; semantic embeddings unavailable for "+fallbacks.join(", ");
    if(success)toast(success+" document"+(success===1?"":"s")+" ready");
  }catch(e){$("upload-status").textContent=e.message;}
  finally{state.uploading=false;$("demo").disabled=false;scope();}
}
function scrollChat(){$("messages").scrollTop=$("messages").scrollHeight;}
function displayMessage(text,role){const m=node("div",text,"message "+role);$("messages").append(m);scrollChat();return m;}
function assistant(result){
  const m=node("div",undefined,"message");const icon=node("span","✦","assistant-icon");const wrap=node("div",undefined,"answer-wrap");
  wrap.append(node("div","DocuMind","answer-name"),node("div",result.answer,"answer-text"));
  const footer=node("div",undefined,"answer-footer");
  for(const c of result.citations||[]){const b=node("button",c.id+" · "+c.location,"citation");b.title=c.document;b.addEventListener("click",()=>openSource(c));footer.append(b);}
  footer.append(node("small",(result.provider==="offline"?"Offline evidence":result.provider)+" · "+result.latency_ms+" ms"+(result.abstained?" · Insufficient evidence":"")));
  const inspect=node("button","View activity","citation");inspect.addEventListener("click",()=>{state.latest=result;state.tab="activity";renderEvidence();if(window.innerWidth<=900)openActivity(result)});footer.append(inspect);
  wrap.append(footer);m.append(icon,wrap);$("messages").append(m);scrollChat();
}
async function ask(question){
  if(state.busy||state.uploading||!question.trim())return;
  if(!state.selected.size){toast("Upload and select at least one document first.");return;}
  const provider=$("provider").value;
  if(provider==="gemini"&&!$("consent").checked){toast("Cloud generation requires your explicit consent.");return;}
  $("welcome")?.remove();displayMessage(question,"user");$("question").value="";$("char-count").textContent="0 / 2000";
  state.busy=true;scope();$("new-chat").disabled=true;$("demo").disabled=true;
  const loading=displayMessage("Retrieving and checking evidence","thinking");
  try{
    const result=await api("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({question,document_ids:[...state.selected],strategy:$("strategy").value,provider,cloud_consent:$("consent").checked})});
    state.latest=result;state.tab="sources";loading.remove();assistant(result);renderEvidence();
  }catch(e){loading.remove();displayMessage("Could not complete the request. "+e.message,"error");toast(e.message)}
  finally{state.busy=false;$("new-chat").disabled=false;$("demo").disabled=false;$("consent").checked=false;scope();}
}
function sourceCard(c){const b=node("button",undefined,"source"),head=node("div",undefined,"source-head");head.append(node("span",c.id),node("span",c.document));b.append(head,node("div",c.location,"source-location"),node("p",c.excerpt));b.addEventListener("click",()=>openSource(c));return b;}
function activityItem(t){const warning=t.stage==="Fallback"||/insufficient|^0 strongly relevant|^0 project title|^found 0 source chunk|^no matching/i.test(t.detail);const x=node("div",undefined,"activity"+(warning?" warning":"")),mark=node("span",warning?"!":"✓"),txt=node("div");txt.append(node("strong",t.stage),node("p",t.detail));x.append(mark,txt);return x}
function renderEvidence(){
  const result=state.latest, target=$("evidence");clear(target);$("source-count").textContent=result?.citations.length||0;
  for(const key of ["sources","activity"]){const el=$(key+"-tab");el.classList.toggle("active",state.tab===key);el.setAttribute("aria-selected",String(state.tab===key))}
  if(!result){const box=node("div",undefined,"evidence-empty");box.append(node("div","⌕"),node("strong","No evidence yet"),node("p","Ask a question to inspect cited passages and the agent's retrieval decisions."));target.append(box);$("agent-metrics").hidden=true;return}
  if(state.tab==="sources"){if(result.citations.length)for(const c of result.citations)target.append(sourceCard(c));else target.append(node("p","No supporting source met the evidence threshold.","empty-mini"))}
  else for(const t of result.trace||[])target.append(activityItem(t));
  const metrics=$("agent-metrics");clear(metrics);metrics.hidden=false;
  for(const [value,label] of [[result.latency_ms+" ms","Response latency"],[String(result.retrieval_calls),"Retrieval calls"]]){const m=node("div",undefined,"metric-box");m.append(node("strong",value),node("span",label));metrics.append(m)}
}
function showDialog(title,children){$("source-title").textContent=title;$("source-body").replaceChildren(...children);if(!$("source-dialog").open)$("source-dialog").showModal();}
function chunkView(location,text){const el=node("div",undefined,"dialog-chunk");el.append(node("strong",location),document.createTextNode(text));return el;}
function openSource(c){showDialog(c.document,[chunkView(c.location+" · "+c.id,c.excerpt)]);}
function openActivity(result){showDialog("Agent activity",result.trace.map(activityItem));}
async function browseDocument(doc){
  try{const r=await api("/api/documents/"+encodeURIComponent(doc.id)+"/sources?limit=25");const items=r.chunks.map(c=>chunkView(c.location,c.text));if(r.total>25)items.push(node("p","Showing first 25 of "+r.total+" indexed chunks."));showDialog(doc.name,items);}catch(e){toast(e.message)}
}
const welcome=$("welcome").cloneNode(true);
function wireSuggestions(){document.querySelectorAll("[data-question]").forEach(b=>b.addEventListener("click",()=>{$("question").value=b.dataset.question;$("question").dispatchEvent(new Event("input"));$("question").focus()}))}
wireSuggestions();
$("new-chat").addEventListener("click",async()=>{if(state.busy)return;try{await api("/api/chat",{method:"DELETE"});$("messages").replaceChildren(welcome.cloneNode(true));wireSuggestions();state.latest=null;renderEvidence();toast("New conversation started.");}catch(e){toast(e.message)}});
$("question").addEventListener("input",()=>{$("char-count").textContent=$("question").value.length+" / 2000";scope()});
$("question").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$("send").disabled)$("chat-form").requestSubmit()}});
$("chat-form").addEventListener("submit",e=>{e.preventDefault();ask($("question").value.trim())});
$("strategy").addEventListener("change",scope);
$("provider").addEventListener("change",()=>{$("cloud-consent").hidden=$("provider").value!=="gemini";$("consent").checked=false});
$("select-all").addEventListener("click",()=>{state.selected=state.selected.size===state.docs.length?new Set():new Set(state.docs.map(d=>d.id));renderDocs()});
$("files").addEventListener("change",e=>{upload([...e.target.files]);e.target.value=""});
$("dropzone").addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();$("files").click()}});
for(const name of ["dragover","dragenter"]){$("dropzone").addEventListener(name,e=>{e.preventDefault();$("dropzone").classList.add("dragging")})}
$("dropzone").addEventListener("dragleave",()=>$("dropzone").classList.remove("dragging"));
$("dropzone").addEventListener("drop",e=>{e.preventDefault();$("dropzone").classList.remove("dragging");upload([...e.dataTransfer.files])});
$("sources-tab").addEventListener("click",()=>{state.tab="sources";renderEvidence()});
$("activity-tab").addEventListener("click",()=>{state.tab="activity";renderEvidence()});
$("close-detail").addEventListener("click",()=>{state.latest=null;renderEvidence()});
$("dialog-close").addEventListener("click",()=>$("source-dialog").close());
$("dialog-done").addEventListener("click",()=>$("source-dialog").close());
$("toggle-docs").addEventListener("click",()=>{const visible=$("documents-panel").classList.toggle("open");$("toggle-docs").setAttribute("aria-expanded",String(visible))});
$("demo").addEventListener("click",async()=>{const files=[new File(["Nova product policy\n\nNova warranty lasts 24 months. Nova returns are accepted within 14 days. Shipping takes 3 business days.\n\nCustomer support is available Monday through Friday."],"Nova Policy.txt",{type:"text/plain"}),new File(["Atlas product policy\n\nAtlas warranty lasts 12 months. Atlas returns are accepted within 30 days. Shipping takes 5 business days.\n\nCustomer support is available every day."],"Atlas Policy.txt",{type:"text/plain"})];await upload(files);$("question").value="Compare warranty terms across both documents";$("question").dispatchEvent(new Event("input"));if(window.innerWidth<=620){$("documents-panel").classList.remove("open");$("toggle-docs").setAttribute("aria-expanded","false")}$("question").focus()});
(async()=>{try{const h=await api("/api/health");for(const option of $("provider").options)option.disabled=!h.providers[option.value];$("status").textContent=h.embedding==="hash:v1"?"Offline-ready":"Semantic index configured";$("status").prepend(node("i"));$("status").classList.add("online");await refreshDocs();}catch(e){$("status").textContent="Disconnected";toast("Cannot connect to the server: "+e.message)}scope()})();
