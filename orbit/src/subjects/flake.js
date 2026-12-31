// Thin secondary fragments. The irregular upper skin has toasted faces,
// the exposed interior is paler and each loose flake tumbles independently.
import {T,random,clamp} from '../../../src/core.js'

import {seatGrain} from './fines.js'

function slab(ring,warp){
  const n=ring.length,p=[],tint=[]
  const top=[],base=[]
  for(let i=0;i<n;i++){
    const [x,z]=ring[i]
    const y=(x*z+.19*x)*warp
    top.push([x*.97,.86+y,z]);base.push([x,-.926+y,z*.922])
  }
  function face(a,b,c,l){
    p.push(...a,...b,...c)
    for(let i=0;i<3;i++)tint.push(1,l,l*l)
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    face(top[j],top[i],[.041,1.037,.021],.608+.055*(i%3))
    face(base[i],base[j],[-.063,-1.13,.049],.743+.047*(i%3))
    face(top[i],top[j],base[j],.906)
    face(top[i],base[j],base[i],.925)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  g.computeVertexNormals()
  return g
}

export function crumbs(parent,data,colors){
  const {grainRange:info,grainTrail:xyz,grainKind:kind,tables,meta}=data
  const total=info.length/5,scale=tables.grainTrail.scale
  const rng=random(1819+meta.seed)
  const surfaces=[
    slab([[-.961,-.113],[-.24,-.91],[1.,-.401],[.821,.233],[-.187,.861]],.252),
    slab([[-.963,-.233],[.048,-.791],[.7,-.515],[.993,.38],[-.43,.802]],.53),
    slab([[-.827,-.169],[.37,-.717],[1.024,.021],[.61,.291],[-.949,.637]],.213),
    slab([[-.981,-.633],[.63,-.572],[1.,.281],[-.1,.893]],.121)
  ]
  const buckets=surfaces.map(()=>[])
  for(let i=0;i<total;i++){
    const type=kind?.[i]??1
    const group=type===2?(rng(0,1)<.46?1:2):(type===1?0:3)
    buckets[group].push(i)
  }
  const offsets=new Uint32Array(total),params=new Float32Array(total*7)
  let cursor=0
  for(let i=0;i<total;i++){
    offsets[i]=cursor
    cursor+=info[5*i+1]*4
    params.set([rng(0,6.283),rng(-1.25,1.25),rng(-.31,.38),rng(-.48,.46),rng(-.39,.59),rng(.47,1.061),rng(-.17,.17)],7*i)
  }
  const color=new T.Color()
  const geometry=surfaces.map((g,id)=>{
    const m=new T.MeshStandardMaterial({vertexColors:true,roughness:id===3?.51:.773,metalness:0})
    const o=new T.InstancedMesh(g,m,buckets[id].length)
    o.frustumCulled=false;o.receiveShadow=o.castShadow=true
    o.instanceMatrix.setUsage(T.DynamicDrawUsage)
    for(const [idx,i] of buckets[id].entries()){
      const cat=info[5*i+3]
      color.set(colors[cat]).multiplyScalar(rng(.686,1.161))
      o.setColorAt(idx,color)
    }
    parent.add(o)
    return o
  })
  const q=new T.Quaternion(),e=new T.Euler(),p=new T.Vector3(),s=new T.Vector3(),matrix=new T.Matrix4()
  let last=-1
  let priorHeight=-1
  for(const o of geometry)o.userData.rigidDebris=true
  return (t,clock,state)=>{
    if(!clock&&t===last&&priorHeight===state.crushed)return
    priorHeight=state.crushed
    last=clock?-1:t
    const at=meta.grainHz*t
    for(let b=0;b<geometry.length;b++){
      const o=geometry[b],indices=buckets[b],vtx=o.geometry.attributes.position.array
      let j=0
      for(;j<indices.length;j++){
        const i=indices[j],k=i*5,m=7*i
        const f=(clock&&clock[i]>=0?clock[i]*meta.grainHz:at)-info[k]
        if(f<-.00001)break
        const r=info[k+2],n=info[k+1],x=Math.min(n-1,Math.max(0,f)),lo=x|0,h=x-lo
        const a=offsets[i]+4*lo,c=lo<n-1?a+4:a
        p.set((xyz[a]+h*(xyz[c]-xyz[a]))*scale[0],
              (xyz[a+1]+h*(xyz[c+1]-xyz[a+1]))*scale[1],
              (xyz[a+2]+h*(xyz[c+2]-xyz[a+2]))*scale[2])
        const travel=(xyz[a+3]+h*(xyz[c+3]-xyz[a+3]))*scale[3]
        const angle=travel/Math.max(.451,r*1.96)
        const bed=p.y>=-.01?clamp((r+.14-p.y)/.141):0
        const tumble=1.-bed*bed*(3.-2.*bed)
        e.set(tumble*(params[m]+angle*params[m+2])+(1.-tumble)*params[m+6],
          params[m+1]+angle*params[m+3],
          tumble*(params[m]+angle*params[m+4])-(1.-tumble)*params[m+6]*.853,'YXZ')
        q.setFromEuler(e)
        s.set(r,r*info[k+4],r*params[m+5])
        matrix.compose(p,q,s)
        if(bed>0){
          const m=matrix.elements
          let y=0
          for(let h=0;h<vtx.length;h+=3)y=Math.min(y,m[1]*vtx[h]+m[5]*vtx[h+1]+m[9]*vtx[h+2])
          m[13]+=(-y-r)*bed
        }
        seatGrain(matrix,vtx,r,meta.die,state.crushed)
        o.setMatrixAt(j,matrix)
      }
      o.count=j;o.visible=j>0
      o.instanceMatrix.needsUpdate=true
    }
  }
}
