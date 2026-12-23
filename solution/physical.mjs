/** Pure measurement. This file has no access to a benchmark or Dan labels. */
import {runSunnyEstimatorFromText as sunny} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/sunnyEstimator.js';
export function canonical(notes,od) {
  const first = notes[0][0] - 1000;
  const rows = ['osu file format v14','[General]','Mode:3','[Difficulty]',
    'CircleSize:4','OverallDifficulty:'+od,'[TimingPoints]','0,500,4,2,1,100,1,0','[HitObjects]'];
  for (const [t,k,e] of notes) {
    const obj = e>t ? '128,0,'+(e-first)+':0:0:0:0:' : '1,0,0:0:0:0:';
    rows.push((k*128+64)+',192,'+(t-first)+','+obj);
  }
  return rows.join('\n')+'\n';
}
export function star(notes,kind) {
  return sunny(canonical(notes,kind==='rc'?9:8.5),{speedRate:1}).star;
}
export function structure(notes) {
  const first=notes[0][0], last=notes.reduce((a,[,,e])=>Math.max(e,a),first);
  const span=Math.max(0.1,(last-first)/1000), count=notes.length;
  const bins=new Int32Array(Math.ceil(span/2)+1);
  const hands=[0,0], prev=[-1e6,-1e6,-1e6,-1e6], end=[-1e6,-1e6,-1e6,-1e6];
  let rows=0,holds=0,doubles=0,rapid=0,overlap=0,heldMs=0,gaps=0,prevRow=first-1;
  for (const [t,k,e] of notes) {
    if (t!==prevRow) {
      rows++;
      gaps+=Math.max(0,t-prevRow-2000);
      prevRow=t;
    } else doubles++;
    if (t-prev[k]<160) rapid++;
    prev[k]=t;
    if (e>t) {
      if (end.some(x=>x>t)) overlap++;
      end[k]=e;
      holds++;
      heldMs+=e-t;
    }
    hands[k>>1]++;
    bins[Math.floor((t-first)/2000)]++;
  }
  const mean=count/bins.length;
  const cv=Math.sqrt(bins.reduce((s,x)=>s+(x-mean)**2,0)/bins.length)/mean;
  const p90=bins.sort()[Math.floor(0.9*(bins.length-1))];
  return {span,ratio:holds/count,nps:count/span,chord:doubles/count,jack:rapid/count,
    imbalance:Math.abs(hands[0]-hands[1])/count,holdLoad:heldMs/(span*4000),
    overlaps:overlap/Math.max(1,holds),release:holds/span,irregularity:cv,
    peak:p90/mean,breakRatio:gaps/(span*1000),rowRate:rows/span};
}
