import {PI,clamp,min,max,abs,lerp,sqrt,exp,random} from '../core.js';
import {STEP,STIFFNESS} from './drive.js';

export const nr=18,nz=48,dieWidth=34,faceSize=nr+8;
export const coreHeight=69.4,billetRadius=19.45,stand=12;
export const travel=34.5,passes=[11.55,23.35];
export const station=(i,j)=>4*(i+(nr+1)*j);
const area=r=>PI*r*r;
const n=4*(nr+1)*(nz+1);

export class SteelSystem{
  constructor(module,seed,options={}){
    const w=this.w=new WebAssembly.Instance(module).exports;
    const rng=random(seed+473589);
    const {temperature=rng(1164,1190),tool=rng(170,226),carbon=.17,friction=rng(.32,.41),
      transfer=rng(.0089,.0117),skin=rng(21,39)}=options;
    this.seed=seed;
    this.settings={temperature,tool,carbon,friction,transfer,skin};
    const {height=coreHeight,radius=billetRadius,bore=0}=options;
    if(height<=0||radius<=0||bore<0||bore>=radius||bore&&!w.bore)throw Error('Invalid hot stock dimensions');
    this.blank={height,radius,bore};
    w.bore?.(bore);
    w.start(radius,height,temperature,tool,carbon,friction,transfer);
    w.coolSkin(skin);
    const view=(id,length)=>new Float32Array(w.memory.buffer,w.data(id),length);
    this.q=view(0,64);
    this.profile=view(1,n);
    this.span=this.q[53]||faceSize;
    this.tractions=view(2,6*this.span);
    this.dies=view(3,2*dieWidth);
    this.committed=-1;
    this.set=0;
    this.h=height;
    this.updateRate(this.h*.3,14);
    this.last=this.ref;
  }
  // The oil root finder probes many trial strokes. They must neither
  // heat the dies nor commit strain. In a uniform power-law material,
  // the velocity scaling is exact. Correct the tangent by resolving the
  // inhomogeneous hot field at the accepted rate.
  updateRate(speed,steps=7){
    const h=this.h,q=this.q;
    this.ref=.30*h;
    this.low=.0058*h;
    this.exponent=max(.054,min(.21,this.q[21]||.137));
    const v=(speed+this.low)*this.ref/(this.ref+this.low);
    const f=this.w.solve(v,steps);
    this.actual=v;
    this.exponent=clamp(q[21],.062,.20);
    this.load=f*(this.ref/v)**this.exponent;
    // Axial elastic compliance in series with irreversible flow.
    this.stiffness();
    this.last=speed;
  }
  stiffness(){
    const E=clamp(57800+(1130-this.q[12])*49,38500,123000);
    this.k=E*this.q[1]/(this.h*this.h);
  }
  predict(d,dt=STEP){
    const z=d-this.set;
    if(z<=0)return 0;
    const {k,load:f,exponent:m,ref,low}=this;
    const elastic=z*k,scale=f/(ref+low)**m;
    if(elastic<=scale*low**m)return elastic;
    // Series relation: d-d_plastic = F/K + v_plastic*dt.
    // Monotone return mapping, safeguarded against vanishing plastic rate.
    let a=0,b=z/dt,x=max(0,b-scale*(b+low)**m/(k*dt));
    const c=k*dt;
    for(let i=0;i<12;i++){
      const stress=scale*(x+low)**m,err=c*x+stress-elastic;
      if(abs(err)<.00002)return stress;
      if(err<0)a=x;else b=x;
      const trial=x-err/(c+m*stress/(x+low));
      x=trial>a&&trial<b?trial:(a+b)*.5;
    }
    return elastic-x*c;
  }
  force(d,s,elapsed){
    return this.committed===s.i?s.reaction:this.predict(d,elapsed);
  }
  prepare(prev,drive){
    if(drive.x+max(1,drive.velocity*STEP*1.3)>=this.set){
      this.updateRate(prev.force?prev.upsetRate:this.ref,9);
      this.ready=prev.i+1;
    }
  }
  advance(s,p){
    const q=this.q,dt=STEP;
    const approach=s.d-this.set;
    if(approach>0&&this.ready!==s.i&&((p.force||0)===0||s.stepPeak>0&&p.phase==='limit'))this.updateRate(this.ref,12);
    if(this.ready!==s.i)this.stiffness();
    const trial=this.predict(s.d);
    let rate=clamp((approach-trial/this.k)/dt,0,84);
    if(rate>.00001&&abs(this.last-rate)>.024*(rate+this.low)){
      this.updateRate(rate,9);
      const check=this.predict(s.d);
      const v=max(0,(approach-check/this.k)/dt);
      if(v>.00001&&abs(v-rate)>.068*(v+this.low))this.updateRate(v,8);
    }
    const accepted=min(s.limit,this.predict(s.d));
    let step=max(0,approach-accepted/this.k);
    if(step<.0000003)step=0;
    if(step>1.41||!Number.isFinite(step))throw Error('Billet step did not converge');
    const mean=step? .5*(p.force+accepted):accepted;
    this.w.update(dt,step,accepted,mean);
    this.set+=step;
    this.h=this.blank.height-this.set;
    s.reaction=s.force=accepted;
    s.indent=this.set+accepted/this.k;
    s.formed=this.set;s.upsetRate=step/dt;
    s.topRadius=q[9];s.bottomRadius=q[8];s.widest=q[3];
    s.topBore=q[52];s.lowBore=q[51];
    s.dieArea=area(s.topRadius)-area(s.topBore);
    s.strain=q[20];s.flowStress=q[10];
    s.equivalentRate=step?q[7]*(step/dt)/this.actual:0;
    s.bulk=q[12];s.cold=q[13];s.hot=q[14];
    s.topHeat=q[37];s.lowerHeat=q[36];s.faceHeat=q[39];
    s.lossAir=q[23];s.lossDie=q[24];s.heating=q[22];
    s.conduction=q[35];s.volume=q[1];s.minVolume=q[15];
    s.hBalance=q[28];s.stationary=q[18];s.workCheck=q[19];
    s.errorN=abs(trial-accepted);s.balanceResidual=q[42];s.volumeError=q[43];s.contactLow=q[44];
    s.rollBottom=q[47]-nr;s.rollTop=q[48]-nr;
    const part=q[5]/max(.01,q[0]);
    s.slipPower=part*accepted*step*.001/dt;
    s.plasticPower=(1-part)*accepted*step*.001/dt;
    s.work=(p.work||0)+mean*step*.001;
    s.elasticJ=.0005*accepted*accepted/this.k;
    if(accepted>.00001){
      const rings=q[46];
      const x=this.tractions.slice(3*this.span,3*(this.span+rings));
      let integral=0,inner=s.topBore;
      for(let i=0;i<rings;i++){
        const outer=x[3*i];
        integral+=(area(outer)-area(inner))*x[3*i+1];
        x[3*i+2]*=s.upsetRate/this.actual;
        inner=outer;
      }
      for(let i=0;i<rings;i++)x[3*i+1]*=accepted/max(.001,integral);
      s.dieRings=x;
    }else s.dieRings=null;
    this.committed=s.i;
    if(!Number.isFinite(q[12]+q[18]+q[28]+q[15])||q[15]<.52||q[28]>.07)
      throw Error('Invalid billet state');
  }
}
export function printDie(s,field){
  const a=s.dieRings;
  if(!a){field.oval(0,0,s.topRadius||billetRadius,s.topRadius||billetRadius,1,false);return}
  const r=s.topRadius||billetRadius,n=a.length/3;
  field.pattern((x,z)=>{
    const u=sqrt(x*x+z*z)/r*a[3*n-3];
    if(u<(s.topBore||0))return 0;
    if(u>a[3*n-3])return 0;
    let k=0;
    while(k<n-1&&u>.5*(a[3*k]+a[3*k+3]))k++;
    if(k===0)return a[1];
    const l=k*3,start=.5*(a[l-3]+(l>3?a[l-6]:0)),end=.5*(a[l-3]+a[l]);
    return lerp(a[l-2],a[l+1],clamp((u-start)/max(.00001,end-start)));
  });
}
export function forgeModel(sys,extra={}){
  return {
    height:(sys.blank?.height??coreHeight)+stand,travel,stages:passes,retreat:14,limit:199900,speed:21.8,clearance:23,dwell:.37,
    fieldWidth:67,steel:sys,dynamicLoad:true,reliefTolerance:.34,
    prepare:(prev,drive)=>sys.prepare(prev,drive),
    force:(d,v,s,t)=>sys.force(d,s,t),
    area:(d,s)=>s.dieArea||area(billetRadius),
    footprint:printDie,
    rebound:s=>({indent:max(s.d,sys.set),force:sys.predict(s.d)}),
    advance(s,p,drive){
      sys.advance(s,p);
      // The proportional valve follows load decay during holds and
      // discharges the line. A restart must first recompress the oil.
      if(s.phase==='hold'||s.phase==='limit'||s.phase==='dwell'||s.phase==='load')
        drive.pump=drive.x+s.force/STIFFNESS;
      extra.advance?.(s,p,drive);
    },
    draw:s=>extra.draw?.(s),dispose:()=>extra.dispose?.()
  };
}
