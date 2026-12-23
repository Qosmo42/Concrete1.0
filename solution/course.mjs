import {readFileSync} from 'node:fs';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const models=new Map();
function getModel(kind) {
  if(kind!=='rc' && kind!=='ln') throw Error('Unknown course branch');
  if(!models.has(kind)) {
    const model=JSON.parse(readFileSync(new URL('./models/'+kind+'-course.json',import.meta.url),'utf8'));
    if(model.mode!==kind) throw Error('Mismatched calibration');
    models.set(kind,model);
  }
  return models.get(kind);
}
export function bias(f,score) {
  const m=getModel(f.kind);
  const logDuration=Math.log(clamp(f.span,180,720)/150);
  const logStar=Math.log(f.observed),starShift=Math.log(f.normalized/f.observed);
  const level=score/10;
  const fields={...f,bias:1,logDuration,logStar,starShift,density:Math.log(Math.max(1,f.nps)),
    variation:f.irregularity,score:level,level2:level**2,logDurationByLevel:logDuration*level,
    starShiftByLevel:starShift*level,holds:f.ratio};
  let adjustment=0;
  for(let i=0;i<m.fields.length;i++) {
    const z=(fields[m.fields[i]]-m.mean[i])/m.scale[i];
    adjustment+=m.coef[i]*clamp(z,-3,3);
  }
  if(!Number.isFinite(adjustment)) throw Error('Invalid course feature');
  return clamp(adjustment,-0.5,0.5);
}
export function courseAdjustment(f,score) {
  // General long-song gate from the 5-minute marathon convention, with
  // a 60s fade-in. Avoid treating short, high-intensity charts as courses.
  const gate=clamp((f.span-270)/60,0,1);
  if(!gate) return 0;
  return gate*bias(f,score);
}
