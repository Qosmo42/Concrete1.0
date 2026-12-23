// Inference counterpart of fit.py. On-disk parameters for RC and LN are separate.
import {readFileSync} from 'node:fs';
const load = mode=>JSON.parse(readFileSync(new URL('./models/'+mode+'.json',import.meta.url),'utf8'));
const models={rc:load('rc'),ln:load('ln')};
export function normalizeStar(row,mode) {
  const m=models[mode],nps=Math.max(1,row.nps),invNps=1/nps;
  if(!m || m.mode!==mode || ((mode==='ln') !== (row.ratio>0.18))) throw Error('Wrong branch');
  const dict = {...row,constant:1,invNps,invNpsSq:invNps**2,invRows:1/Math.max(1,row.rowRate),
    logNps:Math.log(nps),logStar:Math.log(row.observed),loadByNps:row.holdLoad*invNps,
    overlapByNps:row.overlaps*invNps};
  const u=m.referenceSeconds/Math.min(510,Math.max(60,row.span))-1;
  const x = m.keys.map(k=>dict[k]*u).concat(m.keys.map(k=>dict[k]*u*u));
  if(x.length!==m.coef.length || !x.every(Number.isFinite)) throw Error('Invalid features');
  const change=m.coef.reduce((a,v,i)=>a+v*x[i],0);
  return row.observed*Math.exp(Math.max(-0.25,Math.min(0.25,change)));
}
