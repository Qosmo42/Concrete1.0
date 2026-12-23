const agent='WebDataWorkbench/1.0';
const ipv4Bad=s=>{const a=s.split('.').map(Number);return a.length!==4||a.some(n=>!Number.isInteger(n)||n<0||n>255)||a[0]===0||a[0]===10||a[0]===127||a[0]>=224||a[0]===169&&a[1]===254||a[0]===172&&a[1]>=16&&a[1]<=31||a[0]===192&&(a[1]===168||a[1]===0||a[1]===2)||a[0]===100&&a[1]>=64&&a[1]<=127||a[0]===198&&(a[1]===18||a[1]===19||a[1]===51)||a[0]===203&&a[1]===0&&a[2]===113};
export function publicUrl(value){
  let u;try{u=new URL(value)}catch{throw Error('Invalid URL')}
  const h=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>2048||!h.includes('.')||/^[\d.]+$/.test(h)||h.includes(':')||/(^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(h))throw Error('A public HTTPS hostname is required');
  u.hash='';return u;
}
async function checkDns(host,fetcher){
  let count=0;
  for(const type of ['A','AAAA']){
    const r=await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,{headers:{accept:'application/dns-json'},signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error('DNS lookup failed');const data=await r.json();if(data.Status!==0)throw Error('DNS lookup failed');
    for(const a of data.Answer||[]){if(a.type===1){count++;if(ipv4Bad(a.data))throw Error('Non-public DNS address')}if(a.type===28){count++;const s=a.data.toLowerCase();if(!/^[23][0-9a-f]{3}:/.test(s)||s.startsWith('2001:db8:'))throw Error('Non-public DNS address')}}
  }
  if(!count)throw Error('No public DNS address');
}
async function limited(response,max){
  const reader=response.body?.getReader();if(!reader)return '';
  const chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Response exceeds size limit')}chunks.push(value)}
  const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length}return new TextDecoder().decode(bytes);
}
export function robotsAllowed(text,url){
  const groups=[];let group;
  for(const raw of text.split(/\r?\n/)){const line=raw.replace(/#.*/,'').trim(),i=line.indexOf(':');if(i<0)continue;const key=line.slice(0,i).trim().toLowerCase(),v=line.slice(i+1).trim();
    if(key==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group)}group.agents.push(v.toLowerCase())}
    else if(group&&['allow','disallow'].includes(key)&&v&&v.length<500)group.rules.push({allow:key==='allow',v});
  }
  const matches=groups.map(g=>({...g,score:Math.max(-1,...g.agents.map(a=>a==='*'?0:agent.toLowerCase().includes(a)?a.length:-1))})).filter(g=>g.score>=0);
  if(!matches.length)return true;const score=Math.max(...matches.map(g=>g.score));let best;
  for(const rule of matches.filter(g=>g.score===score).flatMap(g=>g.rules)){
    const pattern=rule.v.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replaceAll('*','.*').replace(/\\\$$/,'$');
    if(new RegExp('^'+pattern).test(url.pathname+url.search)&&(!best||rule.v.length>best.v.length||rule.v.length===best.v.length&&rule.allow))best=rule;
  }return !best||best.allow;
}
export async function fetchPage(value,{fetcher=fetch,maxBytes=131072}={}){
  const u=publicUrl(value);await checkDns(u.hostname,fetcher);
  const opts={redirect:'manual',headers:{'user-agent':agent,accept:'text/html,text/plain;q=0.8'},signal:AbortSignal.timeout(8000)};
  const robots=await fetcher(new URL('/robots.txt',u).href,opts);
  if(robots.status!==404&&robots.status!==410){if(!robots.ok){await robots.body?.cancel();throw Error('robots.txt unavailable or redirected')}if(!robotsAllowed(await limited(robots,65536),u))throw Error('robots.txt disallows this URL')}
  const r=await fetcher(u.href,opts);if(!r.ok){await r.body?.cancel();throw Error(`Page returned HTTP ${r.status}; redirects are not followed`)}
  if(!/text\/html|application\/xhtml\+xml/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('Expected HTML response')}
  return {url:u.href,html:await limited(r,maxBytes)};
}
