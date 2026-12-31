import {seatGrain} from './fines.js'
import {T,physical,random} from '../../../src/core.js'

// Submillimetre granules stay in the fracture bed. Instead of following
// just the rigid motion, they stay at a fixed barycentric location on the
// actual stretched, clamped face. Loose ejecta use separate trajectories.
export function granules(parent,data,instances,src,idx,pos,strain,tones){
  const {meta,exposed}=data
  if(!exposed)return ()=>{}
  const rand=random(meta.seed+37817)
  const o=new T.Vector3(),p=new T.Vector3(),q=new T.Vector3()
  const seeds=[],colours=[]
  const bed=meta.giant
  for(let i=0;i<instances.length;i++){
    if(exposed[i]>meta.seconds)continue
    const {a,start,index,len,scale,limit,color}=instances[i]
    const at=idx=>3*(idx-start+a)
    for(let j=index;j<index+len;j+=3){
      const x=idx[j],y=idx[j+1],z=idx[j+2]
      const outer=x-start<limit
      o.fromArray(src,at(x));p.fromArray(src,at(y)).sub(o);q.fromArray(src,at(z)).sub(o)
      const area=p.cross(q).length()*.5*scale*scale
      const density=outer?.207:.296
      let m=Math.floor(area*density+rand())
      for(;m>0;m--){
        const d=Math.sqrt(rand()),v=rand()*d
        const r=(bed?.074:.051)+(bed?.347:.223)*rand()**2.13
        const light=rand(.658,1.331)
        const code=outer?(rand()>.37?8:rand()>.381?color:7):(rand()>.127?8:7)
        colours.push(new T.Color(tones[code]).multiplyScalar(light))
        seeds.push(3*x,3*y,3*z,d-v,v,r,exposed[i],outer?rand(.089,.911):0.,rand(.21,.738),rand(.434,1.14))
      }
    }
  }
  const g=new T.IcosahedronGeometry(1,0),grain=new T.Matrix4()
  const chips=new T.InstancedMesh(g,physical(0xffffff,0.,.704),colours.length)
  chips.frustumCulled=false;chips.receiveShadow=true;chips.castShadow=true
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const info=new Float32Array(seeds),dest=chips.instanceMatrix.array
  for(let j=0;j<colours.length;j++)chips.setColorAt(j,colours[j])
  const sizes=chips.instanceColor.array.slice()
  parent.add(chips)
  return s=>{
    let used=0
    for(let j=0,k=0;j<info.length;j+=10,k+=3){
      const a=info[j],b=info[j+1],c=info[j+2]
      const dt=s.t-info[j+6],threshold=info[j+7]
      if(dt<0)continue
      let f=Math.min(1.,dt/.029)
      if(threshold>0.)f*=Math.min(1.,(strain[a/3]-threshold)/.173)
      if(f<.044)continue
      const r=info[j+5]*f
      o.fromArray(pos,a);p.fromArray(pos,b).sub(o);q.fromArray(pos,c).sub(o)
      o.addScaledVector(p,info[j+3]).addScaledVector(q,info[j+4])
      if(o.y<r*.84)continue
      p.normalize();q.cross(p).normalize()
      let x=p.y*q.z-p.z*q.y,y=p.z*q.x-p.x*q.z,z=p.x*q.y-p.y*q.x
      const t=16*used,d=3*used
      const l=info[j+8]*r,h=info[j+9]*r
      dest[t]=p.x*r;dest[t+1]=p.y*r;dest[t+2]=p.z*r
      dest[t+4]=q.x*l;dest[t+5]=q.y*l;dest[t+6]=q.z*l
      dest[t+8]=x*h;dest[t+9]=y*h;dest[t+10]=z*h
      dest[t+12]=o.x;dest[t+13]=o.y;dest[t+14]=o.z
      // Small inclusions stay on the body as the die passes their
      // centres. Correct the rotated outer shell as one rigid piece.
      if(o.y+1.17*r>s.gap){
        grain.fromArray(dest,t)
        seatGrain(grain,g.attributes.position.array,r,meta.die,s.gap)
        grain.toArray(dest,t)
      }
      const colour=chips.instanceColor.array
      colour[d]=sizes[k];colour[d+1]=sizes[k+1];colour[d+2]=sizes[k+2]
      used++
    }
    chips.count=used;chips.visible=used>0
    if(used)chips.instanceMatrix.needsUpdate=chips.instanceColor.needsUpdate=true
  }
}
