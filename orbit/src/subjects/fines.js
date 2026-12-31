import {T,random,clamp} from '../../../src/core.js'
// Apply a single rigid offset to the entire rotating grain. A separating
// plane in the radial direction or under the face is sufficient. Evaluate
// the detailed hull only when its conservative bound overlaps the tool.
export function seatGrain(matrix,vertices,radius,die,ceiling){
  const m=matrix.elements
  const x=m[12],y=m[13],z=m[14],bound=radius*1.9
  if(y+bound<ceiling||x*x+z*z>(die+bound)**2)return
  const d=Math.sqrt(x*x+z*z),nx=d>0?x/d:1,nz=d>0?z/d:0
  let high=-Infinity,near=Infinity
  for(let i=0;i<vertices.length;i+=3){
    const a=vertices[i],b=vertices[i+1],c=vertices[i+2]
    high=Math.max(high,m[1]*a+m[5]*b+m[9]*c)
    const u=m[0]*a+m[4]*b+m[8]*c,v=m[2]*a+m[6]*b+m[10]*c
    near=Math.min(near,nx*u+nz*v)
  }
  const down=y+high+.002-ceiling,side=die+.003-d-near
  if(down<=0||side<=0)return
  if(side<down){
    m[12]+=nx*side;m[14]+=nz*side
  }else m[13]-=down
}

// The small chips change orientation along their own flight tracks. Their
// bounding radius determines the support, so settling works at any angle.
export function fines(parent,data,material,finish,seed=660){
  if(!data.grainRange)return ()=>{}
  const {grainRange:info,grainTrail:xyz,tables,meta}=data
  const rnd=random(seed),n=info.length/5,k=tables.grainTrail.scale
  const stone=new T.IcosahedronGeometry(1,0)
  const o=new T.InstancedMesh(stone,material,n)
  o.userData.rigidDebris=true
  o.frustumCulled=false;o.receiveShadow=o.castShadow=true
  o.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const detail=new Float32Array(n*6)
  const offset=new Uint32Array(n)
  let j=0
  for(let i=0;i<n;i++){
    offset[i]=j;j+=info[5*i+1]*4
    detail.set([rnd(0,6.283),rnd(-1.25,1.25),rnd(-.46,.49),rnd(-.44,.46),rnd(-.4,.4),rnd(.25,.95)],i*6)
    o.setColorAt(i,finish(info[i*5+3],rnd,info[i*5+2]))
  }
  parent.add(o)
  let previous=-1,priorHeight=-1
  const p=new T.Vector3(),q=new T.Quaternion(),euler=new T.Euler(),s=new T.Vector3(),matrix=new T.Matrix4()
  function draw(t,clock,state){
    const {packing,die}=meta
    if(!clock&&previous===t&&priorHeight===state.crushed)return
    priorHeight=state.crushed
    previous=clock?-1:t;o.visible=false
    const frame=t*meta.grainHz
    for(let i=0;i<n;i++){
      const u=i*5,w=i*6
      const a=(clock&&clock[i]>=0?Math.max(frame,clock[i]*meta.grainHz):frame)-info[u],r=info[u+2]
      if(a<-.00001){
        matrix.makeScale(0,0,0)
      }else{
        const j=Math.max(0,Math.min(a,info[u+1]-1)),b=Math.floor(j)
        const f=j-b,l=offset[i]+b*4,h=b+1<info[u+1]?l+4:l
        p.set((xyz[l]+f*(xyz[h]-xyz[l]))*k[0],(xyz[l+1]+f*(xyz[h+1]-xyz[l+1]))*k[1],(xyz[l+2]+f*(xyz[h+2]-xyz[l+2]))*k[2])
        const length=(xyz[l+3]+f*(xyz[h+3]-xyz[l+3]))*k[3]
        const angle=length/Math.max(.35,r*2.)
        euler.set(detail[w]+detail[w+2]*angle,detail[w+1]+detail[w+3]*angle,detail[w]+detail[w+4]*angle)
        q.setFromEuler(euler)
        const v=info[u+4]
        s.set(r,r*v,r*detail[w+5])
        // Project the settled anisotropic grain onto the surface.
        // The dense ABS phase shortens the remaining stack after its
        // original fracture pass. Carry the loose grit in that bed too.
        if(packing&&state.crushed<packing.height&&p.y>r){
          const u=clamp((die+1.5-Math.hypot(p.x,p.z))/4.5)
          const load=u*u*(3-2*u)*clamp((packing.height-state.crushed)/(packing.height-2*r))
          p.y-=(p.y-r)*load
        }
        matrix.compose(p,q,s)
        if(p.y<r+.074&&p.y>-.05){
          const m=matrix.elements
          let near=0
          const verts=stone.attributes.position.array
          for(let a=0;a<verts.length;a+=3)near=Math.min(near,m[1]*verts[a]+m[5]*verts[a+1]+m[9]*verts[a+2])
          m[13]+=(-near-r)*clamp((r+.074-p.y)/.073)
        }
        seatGrain(matrix,stone.attributes.position.array,r,die,state.crushed)
        o.visible=true
      }
      o.setMatrixAt(i,matrix)
    }
    o.instanceMatrix.needsUpdate=true
  }
  return draw
}
