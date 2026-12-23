// Diagnostic only. No estimation code imports this file. Compare the 115
// standardized public SVR variables with frozen support vectors, not ratings.
import {readFileSync,mkdtempSync,writeFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEvents} from './estimate.mjs';
import {canonical} from './physical.mjs';
const root=new URL('../sources/Koishi/',import.meta.url);
const dir=mkdtempSync(join(tmpdir(),'koishi-audit-'));
const target=join(dir,'extract.mjs');
let extract,kernel;
try {
  const text=readFileSync(new URL('koishi.mjs',root),'utf8');
  writeFileSync(target,text+'\nexport {extractKoishi};\n');
  copyFileSync(new URL('model.json',root),join(dir,'model.json'));
  extract=(await import(pathToFileURL(target))).extractKoishi;
  kernel=JSON.parse(readFileSync(new URL('model.json',root),'utf8')).kernel;
} finally {
  rmSync(dir,{recursive:true,force:true});
}
export function analyze(text) {
  let f;
  try { f=extract(canonical(parseEvents(text),9)).features; }
  catch(e) {
    if (/^(UnsupportedLN|TooShort):/.test(e.message)) return {eligible:false};
    throw e;
  }
  const scaled=kernel.featureNames.map((key,j)=>(Math.log1p(Math.max(0,f[key]))-kernel.mean[j])/kernel.scale[j]);
  let nearest=Infinity;
  for(const v of kernel.support){
    let s=0;
    for(let i=0;i<v.length && s<nearest;i++) s+=(scaled[i]-v[i])**2;
    nearest=Math.min(s,nearest);
  }
  return {eligible:true,sameFeatures:nearest<1e-12,nearFeatures:nearest<1e-4};
}
