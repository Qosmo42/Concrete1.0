import {T,mesh,smooth} from '../../../src/core.js'
import code from '../../geometry/skin.wasm'
let module
export function pasteSurface(stage,data,material,{width=2.86,spacing=.74,carry=.83,deposit=null,inclusions=null,bonds=null,shell=null}={}){
  const wasm=new WebAssembly.Instance(module??=new WebAssembly.Module(code)).exports
  const mem=wasm.memory.buffer
  const {stock,paste,meta,tables}=data
  const n=stock.length/4,g=new T.BufferGeometry()
  const size=bonds?16*n:4*n
  const src=new Float32Array(mem,wasm.markers(),size)
  const points=new Float32Array(mem,wasm.particles(),size)
  src.set(stock);points.set(stock)
  let coverage,crust,stain
  if(shell){
    if(shell.p.length>3*wasm.maxCrust())throw Error('超过外壳表面容量')
    coverage=new Float32Array(mem,wasm.soak(),n)
    crust=new Float32Array(mem,wasm.shells(),shell.p.length)
    stain=new T.BufferAttribute(new Float32Array(mem,wasm.trace(),shell.p.length/3),1).setUsage(T.DynamicDrawUsage)
    shell.g.setAttribute('transfer',stain)
  }
  const v=wasm.maxP()
  const attrs=[]
  for(const [name,address] of [['position',wasm.positions()],['normal',wasm.normals()],['marker',wasm.material()]]){
    const attr=new T.BufferAttribute(new Float32Array(mem,address,3*v),3)
    attr.setUsage(T.DynamicDrawUsage);attrs.push(attr)
    g.setAttribute(name,attr)
  }
  const i=new T.BufferAttribute(new Uint32Array(mem,wasm.indices(),wasm.maxI()),1)
  i.setUsage(T.DynamicDrawUsage);g.setIndex(i)
  const o=mesh(stage.rig.piece,g,material)
  g.setDrawRange(0,0);o.frustumCulled=false
  let ceiling=-1,last=-1,quality=-1,rested=-1
  function update(attr,n){
    attr.clearUpdateRanges();attr.addUpdateRange(0,n)
    attr.needsUpdate=true
  }
  return s=>{
    const f=(s.i-meta.start)/meta.interval
    if(f<0){
      if(stain&&last>=0){stain.array.fill(0);stain.needsUpdate=true}
      inclusions?.(s,null);o.visible=false;last=-1;return
    }
    const ease=Math.round((s.live?.coat??s.live?.hold??0)*172)/172
    const sag=Math.round((s.live?.creep||0)*131)/131
    const moment=ease+sag*512
    if(ceiling===s.gap&&last===f&&quality===stage.quality&&rested===moment)return
    rested=moment
    quality=stage.quality;ceiling=s.gap;last=f
    const keys=tables.paste.shape[0],t=Math.min(keys-1,f)
    const k=Math.floor(t),a=3*k*n,d=Math.min(a+n*3,3*(keys-1)*n)
    const l=t-k,b=tables.paste.scale
    for(let j=0;j<n*3;j+=3){
      const dest=j/3*4
      points[dest]=(paste[a+j]+l*(paste[d+j]-paste[a+j]))*b[0]
      points[dest+1]=(paste[a+j+1]+l*(paste[d+j+1]-paste[a+j+1]))*b[1]
      points[dest+2]=(paste[a+j+2]+l*(paste[d+j+2]-paste[a+j+2]))*b[2]
    }
    if(bonds&&moment>0){
      for(let k=0;k<n;k++){
        const j=4*k
        const r2=points[j]*points[j]+points[j+2]*points[j+2]
        const u=r2/(r2+.641*meta.die*meta.die)
        const level=points[j+1]
        const fall=Math.min(1.17,Math.max(0,level-points[j+3])*u*.126)
        const outside=smooth(.46,1.97,r2/(meta.die*meta.die))
        const kinematic=(.5+.5*Math.sin(src[j]*.62+src[j+2]*.88+.295*src[j+1]))
        const move=1.+ease*u*.024+sag*outside*(.006+.009*kinematic)
        const draw=sag*outside*fall*(.62+.81*kinematic)
        points[j]*=move
        points[j+1]=Math.max(Math.min(level,points[j+3]),level-ease*fall-draw)
        points[j+2]*=move
      }
    }
    deposit?.(points)
    // A yield-stress filling leaves a wedge where it slides off the
    // fractured wall. Advect a thinner layer back along the shear path.
    // These are reconstruction samples, not new mass. The extractor is
    // constrained to the volume of the original filling.
    let stockCount=bonds?bonds(s,points,src):n
    if(bonds){
      const release=smooth(.07,.575,s.t-meta.cues[1].t)
      for(let j=0;j<n*4;j+=4){
        const x=points[j],y=points[j+1],z=points[j+2],r=points[j+3]
        const dx=x-src[j],dz=z-src[j+2]
        const r2=x*x+z*z
        const travel=dx*dx+dz*dz
        if(travel<49||r2<.164*meta.die*meta.die)continue
        const cast=release*smooth(49,366,travel)*smooth(.164,.831,r2/(meta.die*meta.die))
        const u=(.51+.23*Math.sin(x*.269+z*.153)+.26*Math.cos(z*.293-x*.117))
        const w=cast*(meta.white?.677:1.)*(.828+.137*u)
        if(w<.065)continue
        const k=stockCount++*4,stretch=r*w*(2.01+u*2.22)/Math.sqrt(travel)
        const cross=(u-.5)*.913
        points[k]=x-stretch*(dx+cross*dz)
        points[k+2]=z-stretch*(dz-cross*dx)
        points[k+1]=Math.max(.488*r,y-r*w*(1.324+.7*ease+.52*sag+.533*u))
        points[k+3]=r*(1.077+.173*ease)*Math.min(1.,w*1.37)
        src[k]=src[j];src[k+1]=src[j+1];src[k+2]=src[j+2];src[k+3]=points[k+3]
        // A lower ridge where the sticky material pools against the
        // shell. Keep the upper edge torn and let the edge on the plate
        // keep creeping as long as the material is exposed.
        if(!meta.white&&y<16.4){
          const fold=(1.-smooth(9.,16.4,y))*w
          if(fold<.047)continue
          const h=stockCount++*4
          const fall=fold*(.495+.562*u+.57*ease+.63*sag)
          const outward=stretch*(.297+.73*u)*(.4+.84*ease+.67*sag)
          points[h]=x+outward*(dx+cross*dz)
          points[h+2]=z+outward*(dz-cross*dx)
          points[h+1]=Math.max(.338*r,y-Math.min(3.98*r,fall*(1.32*r+.374*y)))
          points[h+3]=r*(.781+.452*(1.-u))*Math.min(1.,fold*1.51)
          src[h]=src[j];src[h+1]=src[j+1];src[h+2]=src[j+2];src[h+3]=points[h+3]
        }
      }
    }
    if(__DEV__)stage.lap?.('shear')
    let step=spacing*[1.371,1.,.759][quality]
    let m
    for(let j=0;j<5;j++){
      m=wasm.reconstruct(stockCount,step,meta.volume,width,s.gap,meta.die,carry)
      if(m>=0)break
      step*=1.24
    }
    if(__DEV__)stage.lap?.('surface')
    if(m<0)throw Error('无法重建夹心表面 '+m)
    if(__DEV__)stage.skinProbe?.({stockCount,step,meta,width,s,carry,points,src,wasm,m,n,crust:shell.p,ease,collapse:smooth(.01,.431,s.t-meta.cues[1].t)})
    if(shell){
      crust.set(shell.p)
      if(wasm.contact(n,crust.length/3,smooth(.01,.431,s.t-meta.cues[1].t),ease)<0)throw Error('花生颗粒定位失败')
      stain.needsUpdate=true
    }
    if(__DEV__)stage.lap?.('contact')
    inclusions?.(s,points,coverage)
    const length=wasm.triangles()*3
    o.visible=length>0
    for(const attr of attrs)update(attr,m*3)
    update(i,length)
    g.setDrawRange(0,length)
  }
}
