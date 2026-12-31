import {T,random,clamp} from '../../../src/core.js'
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js'

// The four long axes of a rotating splinter should not all catch the
// softboxes at once. Use a few distinct chips with planar polished sides,
// scalene footprints and independently oriented spines.
const forms=[
  [[-1,.09,.03],[-.01,-.48,-.71],[.96,-.17,-.16],[.29,.52,.81],[-.76,-.53,.37],[.173,.42,-.54]],
  [[-.77,.33,-.48],[-.507,-.761,.37],[.23,-.52,-.813],[.857,-.36,.234],[.36,.131,.861],[.134,.895,-.29],[-.633,.32,.49]],
  [[-.94,-.16,-.08],[1.,.01,.0],[-.46,.668,.64],[.346,.632,-.626],[-.369,-.545,-.692]],
  [[-.91,.113,.29],[.37,-.91,.1],[.386,.36,-.843],[.35,.5,.733]],
  [[-.912,-.15,-.33],[.925,-.24,-.19],[-.32,.24,.82],[.07,-.738,.53],[-.24,.81,-.382]]
]
function microfinish(){
  const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.176,metalness:.23,envMapIntensity:1.18})
  m.userData.noOcclusion=true
  m.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 look=inverseTransformDirection(-normalize(vViewPosition),viewMatrix);
      vec3 face=inverseTransformDirection(normal,viewMatrix);
      float cosTheta=clamp(-dot(look,face),.0,1.);
      float rim=.042+.958*pow(1.-cosTheta,5.);
      vec3 heading=reflect(look,face);
      vec3 shine=textureCubeUV(envMap,envMapRotation*heading,.117).rgb;
      vec3 trans=textureCubeUV(envMap,envMapRotation*refract(look,face,.659),.26).rgb;
      trans=(.24*trans/(1.+.294*trans)+vec3(.102,.121,.136))*diffuseColor.rgb;
      vec3 cut=shine/(1.+.077*shine)*(.13+.713*rim)+trans;
      outgoingLight=outgoingLight*.486+cut;
      #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=> 'minute-glass-scales'
  return m
}
export function splinters(parent,data,palette){
  const {meta,grainRange:info,grainKind:kind,grainTrail:path,tables}=data
  const n=kind.length,k=tables.grainTrail.scale
  const polymer=typeof palette==='function'
  const rng=random(meta.seed*781+716)
  const scale=new Float32Array(n*3),axis=new Float32Array(n*4),initial=new Float32Array(n*4)
  const offset=new Uint32Array(n),ids=new Uint32Array(n),counts=new Uint32Array(forms.length)
  for(let i=0;i<n;i++)ids[i]=counts[kind[i]]++
  const glossy=polymer?new T.MeshStandardMaterial({color:0xffffff,roughness:.589,metalness:.012}):microfinish()
  const white=new T.MeshStandardMaterial({roughness:polymer?.735:.48,color:0xffffff,envMapIntensity:.94})
  if(meta.id==='claybrick'){
    glossy.metalness=0;glossy.roughness=.884;white.roughness=.947
    glossy.envMapIntensity=.718;white.envMapIntensity=.8
  }
  if(meta.id==='bearing'){
    glossy.metalness=.973;glossy.roughness=.22;glossy.envMapIntensity=.758
    white.metalness=.934;white.roughness=.398;white.envMapIntensity=.649
  }
  glossy.userData.noOcclusion=true
  white.userData.noOcclusion=true
  const nodes=forms.map((v,j)=>{
    const points=v.map(t=>new T.Vector3(...t).clampLength(.01,1.))
    const surface=new ConvexGeometry(points)
    const o=new T.InstancedMesh(surface,j===3?white:glossy,counts[j])
    parent.add(o)
    o.castShadow=o.receiveShadow=j!==3
    o.instanceMatrix.setUsage(T.DynamicDrawUsage)
    o.frustumCulled=false
    return {o,points:Float32Array.from(points.flatMap(p=>p.toArray())),min:Infinity,max:-1}
  })
  const e=new T.Euler(),u=new T.Vector3(),p=new T.Vector3(),s=new T.Vector3()
  const q=new T.Quaternion(),spin=new T.Quaternion(),m=new T.Matrix4()
  let j=0
  for(let i=0;i<n;i++){
    offset[i]=j;j+=info[i*5+1]*4
    const region=kind[i],r=info[i*5+2],aspect=info[i*5+4],tone=info[i*5+3]
    const w=[.46,.77,.344,.86,.69][region]*rng(.56,1.157)
    scale.set([r,r*aspect,r*w],3*i)
    const tint=polymer?palette(tone,rng,r,region):
      new T.Color(0xe5f6fa).multiplyScalar(region===3?rng(.357,.964):rng(.41,1.013))
    if(!polymer&&tone<7&&region!==3&&rng()<.148)tint.lerp(new T.Color(parseInt(palette[tone],16)),rng(.35,.849))
    nodes[region].o.setColorAt(ids[i],tint)
    e.set(rng(-3.14,3.14),rng(-3.14,3.14),rng(-3.14,3.14))
    q.setFromEuler(e).toArray(initial,4*i)
    u.set(rng(-1,1),rng(-1,1),rng(-1,1)).normalize().toArray(axis,4*i)
    axis[4*i+3]=rng(.17,.803)/Math.max(.18,r*1.61)
  }
  let prev=-1
  return function emit(time,gap,clock=null){
    const f=time*meta.grainHz
    if(!clock&&f===prev)return
    for(const node of nodes){
      node.o.count=0;node.max=-1;node.min=Infinity
    }
    for(let i=0;i<n;i++){
      const h=i*5,age=(clock?Math.max(f,clock[i]*meta.grainHz):f)-info[h]
      if(age<-.000011)break
      const last=info[h+1]-1
      const entry=nodes[kind[i]],id=ids[i]
      entry.o.count++
      if(age>=last&&prev-info[h]>=last)continue
      entry.min=Math.min(entry.min,id);entry.max=Math.max(entry.max,id)
      const t=clamp(age,0,last),a=Math.floor(t),frac=t-a
      const lo=offset[i]+a*4,hi=a<last?lo+4:lo
      p.set((path[lo]+frac*(path[hi]-path[lo]))*k[0],
        (path[lo+1]+frac*(path[hi+1]-path[lo+1]))*k[1],
        (path[lo+2]+frac*(path[hi+2]-path[lo+2]))*k[2])
      const along=(path[lo+3]+frac*(path[hi+3]-path[lo+3]))*k[3]
      u.fromArray(axis,4*i)
      q.fromArray(initial,4*i)
      spin.setFromAxisAngle(u,along*axis[4*i+3]).multiply(q)
      s.fromArray(scale,i*3)
      m.compose(p,spin,s)
      if(p.y<=s.x+.076&&p.y>=-.02&&p.x*p.x+p.z*p.z<=193**2){
        let bottom=0
        const points=entry.points,b=m.elements
        for(let h=0;h<points.length;h+=3)bottom=Math.min(bottom,
          points[h]*b[1]+points[h+1]*b[5]+points[h+2]*b[9])
        b[13]=Math.max(-bottom+.0001,p.y+(-bottom-s.x)*clamp((s.x+.073-p.y)/.068))
      }
      if(p.y+s.x>gap&&p.y<gap+17&&(p.x-(meta.offset||0))**2+p.z*p.z<meta.die**2)m.elements[13]=Math.min(gap-s.x,m.elements[13])
      entry.o.setMatrixAt(id,m)
    }
    for(const a of nodes){
      const {o,min,max}=a
      o.visible=o.count>0
      if(min<=max){
        const b=o.instanceMatrix
        b.addUpdateRange(min*16,(max-min+1)*16);b.needsUpdate=true
      }
    }
    prev=clock?-1:f
  }
}
