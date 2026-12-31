import {T,PI,TAU,clamp,lerp,sin,cos,smooth,exp,sqrt,min,max,abs,random,v3} from '../core.js';
import {STEP} from './drive.js';
import {station,coreHeight as H,billetRadius as R,nr,nz,stand as base} from './steel-system.js';

const width=TAU*R;
const {log}=Math;
export const arcWidth=width;
function clip(points,x,y,b){
  let out=[];
  let a=points.at(-1),last=a.x*x+a.y*y-b;
  for(const c of points){
    const d=c.x*x+c.y*y-b;
    if((d<0)!==(last<0)){
      const t=last/(last-d);
      out.push({x:lerp(a.x,c.x,t),y:lerp(a.y,c.y,t)});
    }
    if(d<=0)out.push(c);
    last=d;a=c;
  }
  return out;
}
// Unroll the side wall. Voronoi neighbours across the periodic seam
// share the same edge and edge roughness. Geometry stays in material
// coordinates, even as the original exterior rolls onto the dies.
function cells(rng,count=1570,H,R){
  const width=TAU*R,ds=H/nz;
  const wrap=x=>x-width*Math.round(x/width);
  const neighbours=Math.max(9,Math.ceil(9.12*65/H));
  const seeds=[];
  const bands=Array.from({length:66},()=>[]);
  function add(x,y){
    const p={x,y};seeds.push(p);
    bands[clamp(Math.floor(y*65/H),0,65)].push(p);
  }
  for(let i=0;i<count;i++){
    const x=rng(0,width),y=rng(0,H);
    add(x,y);
    if(rng()<.13){
      const n=rng(2,6)|0,a=rng(-PI,PI);
      for(let j=0;j<n;j++){
        let u=x+rng(-1,1)+.91*j*cos(a),v=y+rng(-.67,.67)+.82*j*sin(a);
        if(v>0&&v<H)add((u+width)%width,v);
      }
    }
  }
  const flakes=[];
  for(const p of seeds){
    const bottom=-min(p.y,11),top=min(H-p.y,11);
    let poly=[{x:-11,y:bottom},{x:11,y:bottom},{x:11,y:top},{x:-11,y:top}];
    const row=Math.floor(p.y*65/H);
    for(let j=max(row-neighbours,0);j<=min(row+neighbours,65);j++)for(const q of bands[j]){
      if(q===p)continue;
      const dx=wrap(q.x-p.x),dy=q.y-p.y;
      const b=dx*dx+dy*dy;
      if(b<83)poly=clip(poly,dx,dy,b*.5);
    }
    let area=0,x=0,y=0;
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],f=a.x*b.y-a.y*b.x;
      area+=f;x+=(a.x+b.x)*f;y+=(a.y+b.y)*f;
    }
    x/=3*area;y/=3*area;area*=.5;
    if(area<.014)continue;
    const px=p.x+x,py=p.y+y,theta=px/R;
    const outline=[];
    let radius=0;
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const u=a.x-x,v=a.y-y;
      radius=max(radius,sqrt(u*u+v*v));
      outline.push([u,v]);
      const dx=b.x-a.x,dy=b.y-a.y;
      if(dx*dx+dy*dy<.26||abs(dy)<.0001)continue;
      // Offset independent of edge traversal direction.
      let sx=wrap(px+u+dx*.5),sy=py+v+dy*.5;
      let q=sin(sx*57.37+sy*17.11)*.048+sin(sy*38.7-sx*7.14)*.059;
      q*=dx>.00001||abs(dx)<.00001&&dy>0?1:-1;
      outline.push([u+.5*dx-q*dy,v+.5*dy+q*dx]);
    }
    flakes.push({x:px,y:py,theta,u:sin(theta),v:cos(theta),area,radius,outline,
      j:min(nz-1,Math.floor(py/ds)),t:py/ds-min(nz-1,Math.floor(py/ds))});
  }
  return flakes;
}

export const stride=10;
function profile(sys,s){
  const {height:H,radius:R,bore}=sys.blank,ds=H/nz;
  const rings=new Float32Array((nz+1)*stride);
  const h=H-s.indent,scale=h/(H-(s.formed||0)),p=sys.profile;
  const caps=new Float32Array(4*(nr+1));
  for(let j=0;j<=nz;j++){
    const i=station(nr,j),k=j*stride;
    const b=station(nr,max(j-1,0)),a=station(nr,min(nz,j+1));
    const dr=p[a]-p[b],dz=(p[a+1]-p[b+1])*scale;
    const length=sqrt(dr*dr+dz*dz);
    const hlog=log(p[i]/R);
    const axis=log(length/(ds*(j&&j<nz?2:1)));
    rings[k]=p[i];rings[k+1]=base+scale*p[i+1];
    rings[k+2]=p[i+2];rings[k+3]=p[i+3];
    rings[k+4]=dz/length;rings[k+5]=-dr/length;
    rings[k+6]=hlog;rings[k+7]=axis;
  }
  for(let j=0;j<=nz;j++){
    const k=j*stride;
    const a=max(0,j-1)*stride,b=min(nz,j+1)*stride;
    const curvature=abs(rings[a+5]-rings[b+5])+abs(rings[a+4]-rings[b+4]);
    rings[k+8]=curvature;
    // The oxide experiences tension in the hoop direction, buckling
    // under meridional shortening, differential contraction and bending.
    rings[k+9]=max(0,rings[k+6]*.49-rings[k+7]*.24+.185*rings[k+3]+.26*curvature
      +.000052*max(0,rings[k+2]-sys.q[13]));
  }
  for(let i=0;i<=nr;i++){
    const a=station(i,0),b=station(i,nz);
    caps[i*4]=p[a];caps[i*4+1]=p[a+2];
    caps[i*4+2]=p[b];caps[i*4+3]=p[b+2];
  }
  let inner=null;
  if(bore){
    inner=new Float32Array((nz+1)*6);
    for(let j=0;j<=nz;j++){
      const i=station(0,j),k=j*6,b=station(0,max(j-1,0)),a=station(0,min(nz,j+1));
      const dr=p[a]-p[b],dy=(p[a+1]-p[b+1])*scale;
      const len=sqrt(dr*dr+dy*dy);
      inner[k]=p[i];inner[k+1]=base+p[i+1]*scale;
      inner[k+2]=p[i+2];inner[k+3]=p[i+3];
      inner[k+4]=-dy/len;inner[k+5]=dr/len;
    }
  }
  return {h,rings,caps,inner,heat:sys.dies.slice()};
}
const sample=(a,k,f)=>a[k]+(a[k+stride]-a[k])*f;
export function ringAt(a,v,out,height=H){
  const ds=height/nz;
  const j=clamp(v/ds,0,nz),k=min(nz-1,j|0)*stride,t=j-k/stride;
  for(let i=0;i<stride;i++)out[i]=sample(a,k+i,t);
  return out;
}
// Heat capacities in J/(mm^3 K), radiation coefficient in W/(mm^2 K^4).
const capacity=.00374,sigma=5.670374419e-14,ambient=24;
const air=(T)=>.84*sigma*((T+273.15)**4-297.15**4)+.000025*(T-ambient);
function oxide(f,rng){
  const {y,theta,area}=f;
  const waves=.21*sin(theta*5+1.3*sin(y*.42))+.22*sin(theta*3-y*.22)+
    .128*cos(theta*8+y*.28)+.134*sin(y*.695+theta*2)+.099*cos(y*.868-theta*13);
  const thin=clamp(.45-waves+rng(-.16,.14));
  const thick=f.thick=lerp(.146,.032,thin)*rng(.71,1.24);
  f.mass=5.16e-3*thick*area;
  f.tint=rng(.86,1.04);
  f.flaw=clamp(.19+waves*1.12+rng(-.26,.24));
  f.crack=lerp(.011,.306,thin)*rng(.54,1.46);
  f.peel=f.crack+lerp(.093,.468,thin)*rng(.55,1.34);
  f.release=f.peel+lerp(.096,.775,thin)*rng(.68,1.61);
  f.density=thick*capacity;
  f.stiffness=rng(.82,1.18);
  f.curl=rng(-.72,.72);
  f.turn=rng(-.68,.68);
  f.push=rng(.51,1.41);
  f.birth=Infinity;
  f.stress=0;f.open=0;f.loose=f.flaw;
}
export function distortion(f,open,lift,a){
  // Circumferential fissures open as the ductile core draws the
  // intervening substrate away. Compressed skin can lift and crease.
  const k=f.j*stride;
  const hoop=sample(a,k+6,f.t),meridian=sample(a,k+7,f.t);
  const sx=exp(-open*max(0,hoop)*(.73+.22*lift));
  const sy=1.-.083*open-.099*lift+min(.078,-meridian*.21)*lift;
  return [sx,sy];
}
const normal=v3(),across=v3(),along=v3();
const basis=new T.Matrix4();
function shed(f,a,s,height=H){
  f.birth=s.i;
  const k=f.j*stride,t=f.t;
  const side=sample(a,k+4,t),up=sample(a,k+5,t);
  normal.set(f.u*side,up,f.v*side).normalize();
  across.set(f.v,0,-f.u);along.crossVectors(normal,across);
  const rotation=new T.Quaternion().setFromRotationMatrix(basis.makeBasis(across,along,normal));
  const r=sample(a,k,t),y=sample(a,k+1,t);
  const [sx,sy]=distortion(f,f.open,f.loose,a);
  f.sx=sx*exp(sample(a,k+6,t));
  f.sy=sy*exp(sample(a,k+7,t));
  const shift=.21+f.thick+min(.24,.14*f.radius);
  const p=v3(r*f.u,y,r*f.v).addScaledVector(normal,shift);
  // Fraction of stored bending energy released kinetically. The areal
  // mass is in kg/m^2, not g. The fragments are thin, not molten steel.
  const dG=(.016+.127*clamp(s.upsetRate/19)**1.3)*f.push;
  const speed=1000*sqrt(2*dG/(5.16*f.thick));
  const v=normal.clone().multiplyScalar(speed).addScaledVector(across,speed*f.turn)
    .addScaledVector(along,speed*f.curl*.62);
  v.y-=s.upsetRate*y/(height+base);
  const omega=min(speed*.45/max(.45,f.radius),147);
  const w=across.clone().multiplyScalar(f.curl*omega).addScaledVector(along,f.turn*omega).addScaledVector(normal,.23*omega);
  const inertia=max(.047,.136*f.radius*f.radius*(f.sx*f.sx+f.sy*f.sy));
  f.free={p,v,w,q:rotation,inertia,floor:0,bounces:0,sleep:false};
  f.poses=[];
  return .5e-9*f.mass*(v.lengthSq()+inertia*w.lengthSq());
}

const handle=v3(),spin=v3(),tangent=v3(),edge1=v3(),edge2=v3(),axial=v3();
const stepRotation=new T.Quaternion(),Y=v3(0,1,0),down=v3(0,-1,0);
function support(f,n){
  const q=f.free.q;
  edge1.set(1,0,0).applyQuaternion(q);edge2.set(0,1,0).applyQuaternion(q);axial.crossVectors(edge1,edge2);
  let x=edge1.dot(n)*f.sx,y=edge2.dot(n)*f.sy;
  let minp=1.e12,dx=0,dy=0;
  for(const [u,v] of f.outline){
    const d=u*x+v*y;
    if(d<minp){minp=d;dx=u;dy=v}
  }
  handle.copy(edge1).multiplyScalar(dx*f.sx).addScaledVector(edge2,dy*f.sy)
    .addScaledVector(axial,axial.dot(n)<0?f.thick*.5:-f.thick*.5);
  return handle.dot(n);
}
function hit(f,n,gap,surface,restitution,mu){
  const d=f.free,{p,v,w,inertia:I}=d;
  if(gap>=0)return 0;
  p.addScaledVector(n,-gap+.0001);
  spin.crossVectors(handle,n);
  const vn=v.dot(n)+spin.dot(w)-surface;
  if(vn>=0)return 0;
  const j=-(1.+restitution)*vn/(1+spin.lengthSq()/I);
  v.addScaledVector(n,j);w.addScaledVector(spin,j/I);
  tangent.crossVectors(w,handle).add(v);
  tangent.addScaledVector(n,-tangent.dot(n));
  let u=tangent.length();
  if(u>.001){
    tangent.multiplyScalar(-1/u);
    spin.crossVectors(handle,tangent);
    const jt=min(mu*j,u/(1+spin.lengthSq()/I));
    v.addScaledVector(tangent,jt);w.addScaledVector(spin,jt/I);
  }
  return .5e-9*f.mass*j*(-vn);
}

function flank(f,s,strip,r){
  const {p}=f.free;
  const end=min(strip.rings.length-stride,nz*stride);
  let best=1.e9,dist=1.e9,x=0,y=0;
  for(let i=0;i<end;i+=stride){
    const a=strip.rings,dr=a[i+stride]-a[i],dy=a[i+stride+1]-a[i+1];
    const u=r-a[i],v=p.y-a[i+1],l=dr*dr+dy*dy;
    const t=clamp((u*dr+v*dy)/max(1.e-12,l)),xx=u-t*dr,yy=v-t*dy;
    const q=xx*xx+yy*yy;
    if(q>=best)continue;
    const h=1./sqrt(l);
    best=q;x=dy*h;y=-dr*h;
    dist=xx*x+yy*y;
  }
  if(dist>f.radius*1.6||best>f.radius*f.radius*3.3&&r>s.widest)return 0;
  normal.set(p.x*x/r,y,p.z*x/r);
  const gap=dist+support(f,normal);
  if(gap>=0)return 0;
  return hit(f,normal,gap,max(0,s.upsetRate)*r/(2*strip.h),.092,.39);
}
function settle(f,floor){
  const d=f.free;
  axial.set(0,0,1).applyQuaternion(d.q);
  stepRotation.setFromUnitVectors(axial,axial.y<0?down:Y);
  d.q.premultiply(stepRotation);
  d.p.y=floor+.5*f.thick+.008;
  d.w.setScalar(0);d.v.setScalar(0);
  d.sleep=true;d.floor=floor;
}
// The small test rig also resolves the curved overhang of a chip against
// the two steps of its particular anvil and the fasteners on that anvil.
function perimeter(f,s,tape,gap,at){
  const d=f.free,{v,w}=d;
  let impulse=0;
  for(let i=0;i<6;i++){
    const depth=tape.platen(f,gap,handle,normal);
    if(depth>=0)break;
    const upper=normal.y<-.0001;
    const energy=hit(f,normal,depth-.0006,upper?-s.rate*normal.y:0,upper?.16:.238,upper?.28:.45);
    impulse+=energy;
    if(energy>tape.min)tape.hit(f,at,energy,upper?1:0);
    if(normal.y>.6){
      if(energy>1.e-10)d.bounces++;
      if(!i){w.multiplyScalar(.84);v.x*=.97;v.z*=.97;}
      if((v.lengthSq()+w.lengthSq()*d.inertia<1150&&d.bounces>=2)||d.bounces>62){
        settle(f,tape.surface(d.p));
        tape.land(f);
        break;
      }
    }
  }
  return impulse;
}
function flight(f,strip,s,tape){
  const d=f.free,{p,q,v,w}=d;
  let impulse=0;
  const count=tape?tape.hz*2:5;
  const dt=STEP/count;
  for(let step=0;step<count&&!d.sleep;step++){
    const at=s.t-STEP+dt*(step+1);
    const ratio=v.length()*.001;
    v.multiplyScalar(1-dt*(.14+ratio*.91));
    v.y-=9810*dt;
    w.multiplyScalar(1-dt*1.86);
    const speed=w.length();
    if(speed>.001){
      stepRotation.setFromAxisAngle(axial.copy(w).multiplyScalar(1/speed),speed*dt);
      q.premultiply(stepRotation).normalize();
    }
    p.addScaledVector(v,dt);
    let r=sqrt(p.x*p.x+p.z*p.z);
    if(r<s.widest+f.radius*1.65&&p.y>=base-.01&&p.y<=s.gap+.01){
      const work=flank(f,s,strip,max(.0001,r));
      if(tape&&work>tape.min)tape.hit(f,at,work,2);
      r=sqrt(p.x*p.x+p.z*p.z);
    }
    if(tape?.platen){
      impulse+=perimeter(f,s,tape,s.gap+(count-step-1)*dt*s.rate,at);
    }else{
    if(r<(tape?.tool??44.1)&&p.y+f.radius*1.6>s.gap){
      const work=hit(f,down,s.gap-p.y+support(f,down),s.rate,.16,.28);
      impulse+=work;
      if(tape&&work>tape.min)tape.hit(f,at,work,1);
    }
    let floor=r<47.9?base:r<59.7?7:r<192.8?0:-62;
    if(r>=49&&r<59){
      const da=Math.atan2(p.x,p.z);
      if((r-54)**2+(54*(da-PI*.25*Math.round(da*4/PI)))**2<10)floor+=2.64;
    }
    if(p.y-floor<f.radius*1.65){
      let gap=p.y-floor+support(f,Y);
      if(gap<0){
        const energy=hit(f,Y,gap,0,.238,.45);
        if(tape&&energy>tape.min)tape.hit(f,at,energy,0);
        if(energy>1.e-10){d.bounces++;impulse+=energy}
        w.multiplyScalar(.84);v.x*=.97;v.z*=.97;
        if((v.lengthSq()+w.lengthSq()*d.inertia<1150&&d.bounces>=2)||d.bounces>62)settle(f,floor);
      }
    }
    }
    if(r>460||p.y< -200){d.sleep=true;d.hidden=true}
    if(tape&&(d.sleep||step%2===1))f.poses.push(p.x,p.y,p.z,q.x,q.y,q.z,q.w);
  }
  if(!tape&&!d.recorded){
    f.poses.push(p.x,p.y,p.z,q.x,q.y,q.z,q.w);
    d.recorded=d.sleep;
  }
  return impulse;
}
function position(f,s){
  const {p}=f.free;
  return {x:p.x,y:p.y,z:p.z,temperature:f.heat,pass:s.pass};
}
export class Millscale{
  constructor(sys,tape=null){
    const rng=random(sys.seed+115304);
    this.seed=sys.seed;this.sys=sys;
    this.tape=tape;
    this.patches=cells(rng,tape?.count,sys.blank.height,sys.blank.radius);
    this.strips=[];this.states=[];this.flying=[];this.mass=0;
    this.flakes=0;this.fractured=0;this.deposits=0;
    this.nextTap=this.nextShed=0;
    let id=0;
    for(const f of this.patches){
      f.id=id++;
      oxide(f,rng);this.mass+=f.mass;
      const a=sys.profile[station(nr,f.j)+2];
      f.heat=a-(f.thick*100+f.flaw**2*134);
    }
    const strip=profile(sys,{indent:0});
    this.strips.push(strip);
    this.save();
  }
  save(){
    const state=new Uint16Array(this.patches.length*2);
    let k=0;
    for(const f of this.patches){
      state[k++]=Math.round(max(0,f.heat)*32);
      state[k++]=Math.round(f.open*255)+Math.round(f.loose*255)*256;
    }
    this.states.push(state);
  }
  advance(s,p,drive){
    const strip=profile(this.sys,s),a=strip.rings;
    this.strips.push(strip);
    let pop=0,ring=0,loud=0,popAt=null,hitAt=null,born=0,cracks=0;
    if(s.force>.1&&p.force<=.1&&!s.unloading){
      drive.once('die'+s.pass,'dieTouch',clamp(.45+.31*sqrt(s.feed/22),.48,1.1),
        {pass:s.pass,temperature:s.topHeat,closure:abs(p.rate),stress:s.force/s.dieArea});
    }
    if(s.upsetRate>.02){
      drive.once('hot'+s.pass,'forge',clamp(.38+.3*s.force/120000+.31*sqrt(s.feed/22),.48,1.14),
        {pass:s.pass,temperature:s.topHeat,stress:s.force/s.dieArea,
          slip:s.slipPower,shake:.17+.14*s.pass,slow:[.41,.129]});
    }
    for(const f of this.patches){
      if(f.free){
        const d=f.free;
        if(!d.sleep){
          const energy=flight(f,strip,s,this.tape);
          if(d.sleep&&!d.hidden)this.deposits++;
          ring+=energy;
          if(energy>loud){loud=energy;hitAt=f}
        }
        const drain=d.sleep? .00084*(f.heat-(d.floor>6?this.sys.settings.tool:ambient)):0;
        f.heat-=STEP*(air(f.heat)*(d.sleep?1:2)+drain)/f.density;
        continue;
      }
      const j=f.j*stride,t=f.t,T=sample(a,j+2,t),h=sample(a,j+1,t);
      f.stress=max(f.stress,sample(a,j+9,t));
      const strain=f.stress*f.stiffness*(1+.33*smooth(1070,782,f.heat));
      const prev=f.open;
      f.open=max(f.open,smooth(f.crack,f.crack+.047+.078*(1-f.flaw),strain));
      f.loose=max(f.loose,f.flaw+(1-f.flaw)*smooth(f.peel*.76,f.release,strain));
      if(prev<.48&&f.open>=.48){
        cracks++;this.fractured++;
        if(this.tape){
          const when=lerp(p.t,s.t,(.48-prev)/(f.open-prev));
          const r=sample(a,j,t);
          this.tape.crack(f,when,strain,r*f.u,h,r*f.v);
        }
      }
      const landed=min(h-base,strip.h+base-h);
      if(landed<.24&&s.force>0)f.trapped=true;
      const gap=f.trapped?0:f.loose;
      const conductance=.00017+(.00196/f.thick)*(1-gap)**3.4;
      const delta=STEP/f.density;
      f.heat+=(conductance*(T-f.heat)-air(f.heat))*delta/(1+conductance*delta);
      if(!f.trapped&&strain>f.release&&s.formed>.004&&landed>max(1.4,f.radius*.63)){
        const q=shed(f,a,s,this.sys.blank.height);
        if(!popAt||q>popAt.q)popAt={f,q};
        pop+=q;born++;
        this.flakes++;this.flying.push(f);
        if(this.tape){
          const {p,q:rot}=f.free;
          f.poses.push(p.x,p.y,p.z,rot.x,rot.y,rot.z,rot.w);
          this.tape.launch(f,s.t,q);
        }else flight(f,strip,s);
      }
    }
    s.scaleEnergy=pop;s.spallMass=(p.spallMass||0)+this.flying.slice(this.flakes-born).reduce((n,f)=>n+f.mass,0);
    s.scaleRate=(p.scaleRate||0)*.842+born;
    s.oxideNoise=(p.oxideNoise||0)*.79+.21*clamp((cracks+born*3.7)/11);
    s.oxideCracks=cracks;s.oxideHits=ring;s.oxideLost=this.flakes;s.oxideLanded=this.deposits;
    if(popAt&&s.t>=this.nextShed){
      drive.event('spall',clamp(.024+.132*sqrt(pop/3.e-6),.03,.33),{...position(popAt.f,s),energy:pop,n:born});
      this.nextShed=s.t+.022;
    }
    if(hitAt&&ring>1.45e-7&&s.t>=this.nextTap){
      drive.event('scaleHit',clamp(.025+.122*sqrt(ring/8.e-6),.035,.264),{...position(hitAt,s),energy:ring});
      this.nextTap=s.t+.028;
    }
    this.save();
  }
}
