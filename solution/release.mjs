// Frozen, secondary LN estimate using the MIT-licensed Dan-Overlay 16-stage
// profile, not new calibration labels. Estimate the head-only SR with MMA Sunny.
import {readFileSync} from 'node:fs';
import {star} from './physical.mjs';
const profile=JSON.parse(readFileSync(new URL('../sources/Dan-Overlay/config/ln_course_profiles.json',import.meta.url),'utf8'));
const centers=Object.values(profile.global).map(p=>p.sr_mean);
for(let i=1;i<centers.length;i++) centers[i]=Math.max(centers[i],centers[i-1]+0.001);
const limits=centers.map((s,i)=>i===0 ? s-0.5*(centers[1]-s) : 0.5*(centers[i-1]+s));
limits.push(1.5*centers.at(-1)-0.5*centers.at(-2));
function project(sr) {
  for(let i=0;i<centers.length;i++) {
    if(sr<limits[i+1]) return 1+i+Math.max(0,(sr-limits[i])/(limits[i+1]-limits[i]));
  }
  return 16.99;
}
export function releaseEstimate(notes,stats) {
  const taps=notes.map(([t,k])=>[t,k,t]);
  const headStar=star(taps,'rc');
  const dp=project(headStar);
  let prev=-Infinity,occ=0,n=0,sum=0,ss=0;
  for(const [t,,end] of notes) {
    if(end<=t) continue;
    const len=end-t;
    n++; sum+=len; ss+=len**2;
    occ+=Math.max(0,end-Math.max(t,prev));
    prev=Math.max(prev,end);
  }
  const occupancy=Math.min(1,occ/Math.max(1,notes.at(-1)[0]-notes[0][0]));
  const cv=sum ? Math.sqrt(Math.max(0,n*ss/(sum*sum)-1)) : 0;
  const fields={dp_sr:dp,hold_occupancy:occupancy,simultaneous_hold:stats.overlaps,
    release_density:stats.release,ln_duration_cv:cv,dp_sr_x_hold_occ:dp*occupancy,bias:1};
  const {feature_order,coefs}=profile.regression;
  const predicted=feature_order.reduce((s,k,i)=>s+fields[k]*coefs[i],0);
  // DP 1.5 denotes the centre of the first grade.
  return {releaseDan:Math.max(1,Math.min(16.99,predicted))-0.5,headStar};
}
