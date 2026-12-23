// Generate playable note grids from scratch. No chart files, songs, sample
// manifest, play history or evaluation outputs are read by this program.
import {star,structure} from './physical.mjs';
import {fileURLToPath} from 'node:url';
export function random(seed) {
  return () => {
    let a = seed = (seed+0x6d2b79f5)|0;
    a = Math.imul(a^(a>>>15),a|1);
    a ^= a+Math.imul(a^(a>>>7),a|61);
    return ((a^(a>>>14))>>>0)/4294967296;
  };
}
const profiles={
  // events/second interval, jump, hand, repeat, held, length in steps
  rc:[
    [5,22,0.035,0.00,0.01,0.01,2], // stream
    [5,18,0.33,0.03,0.05,0.02,2], // jumpstream
    [4,16,0.46,0.19,0.1,0.04,2],  // handstream
    [3,11,0.58,0.22,0.61,0.01,2], // chordjack
    [5,18,0.22,0.07,0.25,0.05,3], // mixed
    [3,10,0.40,0.12,0.45,0.10,3], // anchors
    [5,23,0.11,0.01,0.03,0.06,3], // stairs
    [3,13,0.28,0.07,0.14,0.11,3], // hybrids
  ],
  ln:[
    [2,13,0.18,0.03,0.13,0.45,4], // hybrid
    [2,15,0.30,0.04,0.05,0.72,2], // short releases
    [2,12,0.12,0.02,0.18,0.90,5], // overlapping
    [2,16,0.35,0.10,0.14,0.97,2], // dense
    [2,13,0.08,0.01,0.04,1,4],    // full long
    [2,9,0.42,0.10,0.26,0.65,5],  // staggered
    [2,16,0.07,0.01,0.12,0.36,4], // taps under holds
    [2,12,0.18,0.03,0.16,1,3],    // inverse
  ],
};

// A family is a newly generated ~30 second motif. Each labelled observation
// is the same material played for a different duration. Siblings never split.
export function family(kind,id) {
  const rng=random((kind==='rc'?0x12fa293:0x62c931a)^Math.imul(id+1,1000003));
  const style = id%profiles[kind].length;
  const [lo,hi,jump,hand,repeat,hold,length]=profiles[kind][style];
  const hz=lo*Math.pow(hi/lo,rng());
  const step=1000/hz, n=Math.round(30*hz/8)*8;
  const offset=(rng()*2-1)*0.2, swing=style===4||style===7 ? rng()*0.24 : 0;
  const motif=[], busy=[-10,-10,-10,-10];
  let lastMask=0, slow=0;
  for (let row=0;row<n;row++) {
    if (row%32===0) slow=rng()<0.18;
    if ((slow && row%2) || rng()<0.035 || row===n-1) continue;
    const at=Math.round((row+(row%2)*swing)*step);
    const choices = [];
    for(let lane=0;lane<4;lane++) {
      if (busy[lane]>=at) continue;
      let weight = (lastMask>>lane)&1 ? repeat : 1-repeat;
      if(kind==='rc' && style===6 && lane===row%4) weight+=4;
      if (style===5 && lane===1) weight*=2;
      choices.push([lane,-Math.log(Math.max(1e-14,rng()))/(weight+0.003)]);
    }
    choices.sort((a,b)=>a[1]-b[1]);
    const width=rng()<hand ? 3 : rng()<jump+offset*0.3 ? 2 : 1;
    const selected=choices.slice(0,width).map(x=>x[0]).sort();
    lastMask=0;
    for(const lane of selected) {
      const duration = rng()<hold ? Math.max(0.5,Math.ceil(rng()*length)-(style===5?0.5:0)) : 0;
      let tail = Math.min(Math.round((n-0.5)*step), Math.round(at+duration*step));
      if(tail-at<30) tail=at;
      busy[lane]=tail+Math.min(25,step*0.3);
      lastMask|=1<<lane;
      motif.push([at,lane,tail]);
    }
  }
  const period=Math.round(step*n);
  return {style,period,motif};
}
export function repeatMotif({motif,period},count) {
  const notes=[];
  for(let j=0;j<count;j++) {
    for (const [t,k,e] of motif) notes.push([j*period+t,k,j*period+e]);
  }
  return notes;
}
export function* records(kind,id) {
  const f=family(kind,id);
  const reference=star(repeatMotif(f,5),kind); // about 150 seconds
  for(const count of [2,4,7,11,17]) {
    const notes=repeatMotif(f,count);
    const stats=structure(notes);
    if((stats.ratio>0.18)!==(kind==='ln')) throw Error('Incorrect synthetic branch');
    const observed=star(notes,kind);
    if (!(reference>0 && observed>0)) throw Error('Invalid physical target');
    yield {kind,id,style:f.style,count,...stats,observed,reference};
  }
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const [kind,part,jobs,groups]=process.argv.slice(2);
  if(!Object.hasOwn(profiles,kind)) throw Error('Expected rc or ln');
  for (let id=Number(part);id<Number(groups);id+=Number(jobs)) {
    for(const row of records(kind,id)) console.log(JSON.stringify(row));
  }
}
