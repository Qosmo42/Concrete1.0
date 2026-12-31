import {T,mesh} from '../../../src/core.js'
import {Sector,splitState} from '../physics/splitting.js'
const {sin,cos}=Math

export function knot(x,y,z){
  return .239*sin(x*.274+z*.138+.01*y)+.211*cos(x*.136+z*.347-y*.063)+.101*sin(x*.762-z*.077)
}

// Area-weighted normal of the explicit triangular skin, in the same
// interleaved arrays that feed the renderer. Quads adjacent to a central
// pole can include a zero triangle; only sum the oriented area.
function resample(g){
  const P=g.attributes.position.array,N=g.attributes.normal.array,F=g.index.array
  N.fill(0)
  for(let l=0;l<F.length;l+=3){
    const i=3*F[l],j=3*F[l+1],k=3*F[l+2]
    const a=P[j]-P[i],b=P[j+1]-P[i+1],c=P[j+2]-P[i+2]
    const u=P[k]-P[i],v=P[k+1]-P[i+1],w=P[k+2]-P[i+2]
    const x=b*w-c*v,y=c*u-a*w,z=a*v-b*u
    N[i]+=x;N[i+1]+=y;N[i+2]+=z
    N[j]+=x;N[j+1]+=y;N[j+2]+=z
    N[k]+=x;N[k+1]+=y;N[k+2]+=z
  }
  for(let i=0;i<N.length;i+=3){
    const x=N[i],y=N[i+1],z=N[i+2]
    const f=1/Math.sqrt(1e-27+x*x+y*y+z*z)
    N[i]=x*f;N[i+1]=y*f;N[i+2]=z*f
  }
  g.attributes.normal.needsUpdate=true
}
function surface(d,rows,start){
  const size=rows.reduce((n,p)=>n+p[2]*p[3],0)
  const cells=rows.reduce((n,p)=>n+(p[2]-1)*(p[3]-1),0)
  const ix=new Uint32Array(cells*6)
  const g=new T.BufferGeometry()
  const base=new Float32Array(size*3),tree=new Float32Array(size*4)
  const detail=new Float32Array(size)
  const lc=d.tables.liveEdge.scale,fc=d.tables.periderm.scale
  let j=0,t=0
  const layout=[]
  for(const [,kind,n,m,flip]of rows){
    layout.push({at:j,n,m,kind})
    for(let i=0;i<n;i++)for(let k=0;k<m;k++,j++){
      const a=(start+j)*3
      const x=base[j*3]=lc[0]*d.liveEdge[a]
      const y=base[j*3+1]=lc[1]*d.liveEdge[a+1]
      const z=base[j*3+2]=lc[2]*d.liveEdge[a+2]
      detail[j]=knot(x,y,z)
      tree[4*j]=fc[0]*d.periderm[a]
      tree[4*j+1]=fc[1]*d.periderm[a+1]
      tree[4*j+2]=fc[2]*d.periderm[a+2]
      tree[4*j+3]=kind
      if(i===n-1||k===m-1)continue
      const b=flip?j+1:j+m,c=flip?j+m:j+1
      ix[t++]=j;ix[t++]=b;ix[t++]=c
      ix[t++]=b;ix[t++]=j+m+1;ix[t++]=c
    }
  }
  g.setIndex(new T.BufferAttribute(ix,1))
  g.setAttribute('position',new T.BufferAttribute(base.slice(),3).setUsage(T.DynamicDrawUsage))
  g.setAttribute('normal',new T.BufferAttribute(new Float32Array(base.length),3).setUsage(T.DynamicDrawUsage))
  const horizon=d.cavity.subarray(3*start,3*(start+size))
  g.setAttribute('pore',new T.BufferAttribute(horizon,3,true))
  g.setAttribute('wood',new T.BufferAttribute(tree,4))
  g.setAttribute('original',new T.BufferAttribute(base,3))
  resample(g)
  const idle=g.attributes.normal.array.slice()
  // The centre of a polar cap has coincident vertices. Give them
  // the same reliable normal as the sawn plane.
  for(const {kind,m,at}of layout)if(kind===1||kind===2){
    for(let l=at;l<at+m;l++){
      idle[3*l]=0;idle[3*l+1]=kind===1?1:-1;idle[3*l+2]=0
    }
  }
  g.attributes.normal.array.set(idle)
  g.boundingSphere=new T.Sphere(new T.Vector3(0,d.meta.height/2,0),d.meta.height+32)
  return {g,layout,idle,base,size,detail}
}

export function timberBlocks(parent,d,material){
  let start=0
  const sectors=d.meta.blocks.map((_,k)=>{
    const block=new Sector(d,k)
    const model=surface(d,d.meta.wood.filter(p=>p[0]===k),start)
    const part=mesh(parent,model.g,material)
    part.frustumCulled=false
    let stored=true,lastGap=-10
    const {g,base,detail,idle}=model
    const positions=g.attributes.position,normals=g.attributes.normal
    function draw(f){
      block.apply(f)
      if(f.free||!f.depth){
        part.quaternion.copy(block.q)
        part.position.copy(block.p)
        if(!stored){
          positions.array.set(base);normals.array.set(idle)
          positions.needsUpdate=normals.needsUpdate=true
          stored=true
        }
        return
      }
      part.position.set(0,0,0);part.quaternion.identity()
      if(!stored&&lastGap===f.depth)return
      stored=false;lastGap=f.depth
      const p=positions.array
      for(let j=0,i=0;j<base.length;j+=3,i++)block.displacement(base[j],base[j+1],base[j+2],detail[i],p,j)
      positions.needsUpdate=true;resample(g)
    }
    start+=model.size
    return {part,block,model,draw}
  })
  if(start*3!==d.liveEdge.length)throw Error('木料剖面不完整')
  function draw(s){
    const f=splitState(s,d)
    for(const item of sectors)item.draw(f)
    return f
  }
  return {sectors,draw}
}
