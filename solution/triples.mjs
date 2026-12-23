/**
 * Independent smoothness exercises. Only synthetic charts use a tempo sweep.
 * The benchmark is always run at 1.0. Output goes to a local training process.
 */
import {family,repeatMotif,random} from './synthesize.mjs';
import {canonical} from './physical.mjs';
import {features,combine,anchor} from './estimate.mjs';
import {courseAdjustment} from './course.mjs';
import {once} from 'node:events';

const [part,jobs,groups] = process.argv.slice(2).map(Number);
for(let id=part;id<groups;id+=jobs) {
  for(const kind of ['rc','ln']) {
    const rng=random(Math.imul(id+1,14611)^(kind==='rc'?29319:1120381));
    const motif=family(kind,id+960);
    const original=repeatMotif(motif,3+Math.floor(5*rng()));
    for(const view of [-1,0,1]) {
      // Generate nearby clock grids on a log-symmetric interval. Mirror
      // alternate renderings, which should not change a two-hand rating.
      const rate=Math.exp(view*0.04);
      const notes=original.map(([t,k,e])=>[Math.round(t/rate),view?3-k:k,Math.round(e/rate)]);
      notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      const f=await features(notes);
      if(f.kind!==kind) throw Error('Unexpected generated branch');
      const adjustment=courseAdjustment(f,anchor(f));
      const dan=combine(f,adjustment);
      const text=kind==='rc' ? Buffer.from(canonical(notes,8)).toString('base64') : null;
      const out=JSON.stringify({kind,id,style:motif.style,view,f:{...f,adjustment,dan},text});
      if(!process.stdout.write(out+'\n')) await once(process.stdout,'drain');
    }
  }
}
