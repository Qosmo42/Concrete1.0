import {T,mesh,random,clamp} from '../../../src/core.js'
import {bladeEdge} from '../physics/splitting.js'

// Real, irregular slivers. The heartwood, bark and sapwood chips share one
// draw but have independent trajectories including their angular phase.
export function shavings(stage,d){
  const {meta:m,shaving:info,flakes:rest,shavingPose:path}=d
  const n=info.length/3
  const geometry=new T.BufferGeometry()
  const P=new Float32Array(36*n),albedo=new Float32Array(36*n)
  const start=new Uint32Array(n)
  const ids=new Uint32Array(60*n)
  const rnd=random(4987+m.seed*435)
  const channel=new T.Color()
  let q=0,z=0
  for(let i=0;i<n;i++){
    const base=12*i,shade=info[3*i+2]
    start[i]=q;q+=7*info[3*i+1]
    const color=shade===0?0xffda9e:shade===1?0xc18047:m.white?0xd5c9b4:0x613e26
    channel.setHex(color).multiplyScalar(rnd(.46,1.09))
    for(let j=0;j<12;j++){
      const a=3*(base+j),s=rnd(.626,1.11)
      albedo[a]=channel.r*s;albedo[a+1]=channel.g*s;albedo[a+2]=channel.b*s
    }
    const tri=(a,b,c)=>{ids[z++]=base+a;ids[z++]=base+b;ids[z++]=base+c}
    for(let y=0;y<3;y++)for(let x=0;x<3;x++){
      const a=y*3+x,b=y*3+(x+1)%3
      tri(a,b,a+3);tri(b,b+3,a+3)
    }
    tri(2,1,0);tri(9,10,11)
  }
  geometry.setAttribute('position',new T.BufferAttribute(P,3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color',new T.BufferAttribute(albedo,3))
  geometry.setIndex(new T.BufferAttribute(ids,1))
  const mat=new T.MeshStandardMaterial({metalness:0.,roughness:.816,side:T.DoubleSide,vertexColors:true,flatShading:true})
  const item=mesh(stage.rig.piece,geometry,mat)
  item.frustumCulled=false
  const quat=new T.Quaternion(),next=quat.clone(),transform=new T.Matrix4()
  const scale=d.tables.shavingPose.scale
  const read=(out,a)=>out.set(path[a+3]*scale[3],path[a+4]*scale[4],path[a+5]*scale[5],path[a+6]*scale[6]).normalize()
  return f=>{
    let i=0
    for(;i<n;i++){
      const age=f.i-info[i*3]
      if(age<0)break
      const last=info[i*3+1]-1
      const j=Math.min(Math.floor(age),last),w=clamp(age-j)
      const a=start[i]+7*j,b=a+(j<last?7:0)
      read(quat,a);read(next,b);quat.slerp(next,w)
      const h=transform.makeRotationFromQuaternion(quat).elements
      const x=(path[a]+(path[b]-path[a])*w)*scale[0]
      const y=(path[a+1]+(path[b+1]-path[a+1])*w)*scale[1]
      const z=(path[a+2]+(path[b+2]-path[a+2])*w)*scale[2]
      let floor=0.
      for(let k=36*i,end=k+36;k<end;k+=3){
        const X=rest[k],Y=rest[k+1],Z=rest[k+2]
        P[k]=x+X*h[0]+Y*h[4]+Z*h[8]
        P[k+1]=y+X*h[1]+Y*h[5]+Z*h[9]
        P[k+2]=z+X*h[2]+Y*h[6]+Z*h[10]
        floor=Math.max(floor,.00063-P[k+1])
      }
      for(let k=36*i,end=k+36;k<end;k+=3){
        P[k+1]+=floor
        if(P[k+1]<f.gap)continue
        const w=bladeEdge(m,P[k+1]-f.gap)+.003
        if(Math.abs(P[k+2])<=m.width&&Math.abs(P[k])<w)P[k]=x>0?w:-w
        if(m.white&&Math.abs(P[k])<=m.width&&Math.abs(P[k+2])<w)P[k+2]=z>0?w:-w
      }
    }
    item.visible=i>0
    geometry.setDrawRange(0,i*60)
    geometry.attributes.position.needsUpdate=true
  }
}
