/**
 * Independent procedural exercise. Predict one song's effort from a course
 * assembled from it. At native rate, inter-song rests permit some recovery.
 * Do not train on any archived chart, real play, metadata or human label.
 */
import {family,repeatMotif,random} from './synthesize.mjs';
import {features,anchor} from './estimate.mjs';
import {fileURLToPath} from 'node:url';

export function concatenate(song,count,rest) {
  const span=song.reduce((a,[,,e])=>Math.max(a,e),0);
  const out=[];
  for(let j=0;j<count;j++) {
    const start=(span+rest)*j;
    for(const [t,k,e] of song) out.push([start+t,j%2?3-k:k,start+e]);
  }
  out.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  return out;
}
export async function* coursePairs(kind,id) {
  const gen=random(Math.imul(id+1,13579)^(kind==='rc'?917891:966673));
  const f=family(kind,640+id);
  const song=repeatMotif(f,4+Math.floor(gen()*3));
  const base=await features(song,{withKoishi:false});
  const reference=anchor(base);
  const rest=Math.round(2500+gen()*5000);
  for(const count of [2,3,4]) {
    const notes=concatenate(song,count,rest);
    const context=await features(notes,{withKoishi:false});
    if (context.holdLoad>1 || context.chord>0.75 || !Number.isFinite(context.observed)) throw Error('Malformed course');
    if (context.kind!==kind || base.kind!==kind) throw Error('Unexpected synthetic branch');
    const score=anchor(context);
    if(!Number.isFinite(score) || !Number.isFinite(reference)) throw Error('Non-finite score');
    const {span,observed,normalized,nps,chord,jack,ratio,holdLoad,release,irregularity,overlaps}=context;
    yield {kind,id,style:f.style,count,span,observed,normalized,nps,chord,jack,ratio,
      holdLoad,release,irregularity,overlaps,score,reference};
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const [kind,part,jobs,groups]=process.argv.slice(2);
  for (let id=Number(part);id<Number(groups);id+=Number(jobs)) {
    for await(const row of coursePairs(kind,id)) console.log(JSON.stringify(row));
  }
}
