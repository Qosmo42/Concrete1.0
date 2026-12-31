import {clamp,lerp,smooth} from '../core.js';

// Presentation time can stretch a fracture over many display frames. Keep
// simulation time monotone and invertible, including across successive hits.
export function timeScale(t,rate,end){
  if(t>=end)return 1;
  return lerp(rate,1,smooth(0,.061,t-end+.061));
}
export class ReplayClock {
  constructor(drive,smart=true,speed=1){
    this.speed=speed;
    this.simEnd=drive.state.t;
    this.step=drive.history[1]?.t||1/120;
    const table=this.table=new Float64Array(drive.history.length);
    const events=smart?drive.events.filter(e=>e.slow):[];
    let event=0,rate=1,until=0;
    for(let k=1;k<table.length;k++){
      const t=drive.history[k-1].t;
      while(event<events.length&&events[event].t<=t+1e-8){
        const e=events[event++];rate=e.slow[0];until=e.t+e.slow[1];
      }
      table[k]=table[k-1]+this.step/(speed*timeScale(t,rate,until));
    }
    this.duration=table[table.length-1];
  }
  wall(t){
    if(t>=this.simEnd)return this.duration;
    const i=clamp(t/this.step,0,this.table.length-1),k=Math.floor(i);
    return k===this.table.length-1?this.duration:lerp(this.table[k],this.table[k+1],i-k);
  }
  sim(time){
    if(time>=this.duration)return this.simEnd;
    if(time<=0)return 0;
    const a=this.table;
    let lo=0,hi=a.length-1;
    while(hi-lo>1){
      const m=(hi+lo)>>1;
      if(a[m]<=time)lo=m;else hi=m;
    }
    return (lo+(time-a[lo])/(a[hi]-a[lo]))*this.step;
  }
  rate(t){
    if(t>=this.simEnd)return this.speed;
    const k=clamp(Math.floor(t/this.step+1e-7),0,this.table.length-2);
    return this.step/(this.table[k+1]-this.table[k]);
  }
}
