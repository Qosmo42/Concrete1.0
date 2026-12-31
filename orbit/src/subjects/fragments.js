import {T,mesh} from '../../../src/core.js'

// Interpolate on the unit quaternion sphere. Same sign on successive poses
// is guaranteed by the writer. The final active pose of a retired shard is
// held until the exact cut, instead of interpolating to an empty record.
export function rigidBodies(data,channel='motion',life='life'){
  const keys=data[channel],range=data[life]
  const {scale,shape:[frames,count]}=data.tables[channel]
  const matrices=new Float32Array(count*12),active=new Uint8Array(count)
  let prev=-1
  function sample(f,cursors=null){
    if(!cursors&&f===prev)return
    prev=cursors?-1:f
    f=Math.min(Math.max(f+1e-4,0),frames-1)
    for(let i=0;i<count;i++){
      const cursor=cursors?Math.min(cursors[i]+1e-4,frames-1):f
      const a=cursor|0,t=cursor-a,v=1.-t
      if(a<range[i*2]||a>=range[i*2+1]){active[i]=0;continue}
      active[i]=1
      const j=(a*count+i)*7,b=a+1<range[i*2+1]&&a+1<frames?j+count*7:j
      const x=v*keys[j+3]+t*keys[b+3],y=v*keys[j+4]+t*keys[b+4],
        z=v*keys[j+5]+t*keys[b+5],w=v*keys[j+6]+t*keys[b+6]
      const q=2/(x*x+y*y+z*z+w*w||1),u=x*q,h=y*q,r=z*q
      const k=i*12
      matrices[k]=1-h*y-r*z; matrices[k+1]=u*y-r*w; matrices[k+2]=u*z+h*w
      matrices[k+4]=u*y+r*w; matrices[k+5]=1-u*x-r*z; matrices[k+6]=h*z-u*w
      matrices[k+8]=u*z-h*w; matrices[k+9]=h*z+u*w; matrices[k+10]=1-u*x-h*y
      matrices[k+3]=(v*keys[j]+t*keys[b])*scale[0]
      matrices[k+7]=(v*keys[j+1]+t*keys[b+1])*scale[1]
      matrices[k+11]=(v*keys[j+2]+t*keys[b+2])*scale[2]
    }
  }
  const M=new T.Matrix4()
  function matrix(i,target=M){
    const m=matrices,k=i*12
    return target.set(m[k],m[k+1],m[k+2],m[k+3],m[k+4],m[k+5],m[k+6],m[k+7],m[k+8],m[k+9],m[k+10],m[k+11],0,0,0,1)
  }
  function apply(i,o){
    o.visible=!!active[i]
    if(!active[i])return false
    o.matrixAutoUpdate=false
    matrix(i,o.matrix);o.matrixWorldNeedsUpdate=true
    return true
  }
  return {sample,matrices,active,count,matrix,apply}
}

// Single draw call, common vertex transforms in the shadow map, reflection,
// contact occlusion and beauty pass. Positions are in the working coordinates
// of each detached part. All custom attributes remain in material space.
export function fragments(parent,data,material,custom={},pose=rigidBodies(data),gpu=false){
  const {vertices:rest,bodies:list,normals}=data
  const src=Float32Array.from(normals,v=>v*data.tables.normals.scale)
  const p=gpu?rest:new Float32Array(rest.length),normal=gpu?src:new Float32Array(rest.length)
  const g=new T.BufferGeometry()
  const use=(name,a,n,live=false)=>{
    const b=new T.BufferAttribute(a,n)
    if(live)b.setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,b)
    return b
  }
  const pos=use('position',p,3,!gpu),dir=use('normal',normal,3,!gpu)
  for(const [key,w] of Object.entries(custom)){
    if(w===0)continue
    if(typeof w==='number')use(key,data[key],w)
    else if(w.length===2&&typeof w[1]==='number')use(key,w[0],w[1])
    else throw Error('Unexpected attribute '+key)
  }
  const body=new Float32Array(p.length/3)
  for(let i=0;i<list.length;i+=3)body.fill(list[i],list[i+1],list[i+1]+list[i+2])
  use('fragmentId',body,1)
  if(gpu)return rigidSkin(parent,g,material,pose,body,list)
  const o=mesh(parent,g,material)
  o.frustumCulled=false
  let last=-1,ceiling=null
  const alive=new Uint8Array(list.length/3)
  function draw(f,mask,gap=null,cursors=null){
    if(!cursors&&f===last&&!mask&&ceiling===gap)return
    last=cursors?-1:f;ceiling=gap;pose.sample(f,cursors,gap)
    let any=false,lo=p.length,hi=0
    for(let i=0;i<list.length;i+=3){
      const id=list[i],start=list[i+1]*3,end=start+list[i+2]*3
      if(!pose.active[id]||mask&&!mask(id,i/3)){
        if(alive[i/3]){
          p.fill(0,start,end)
          alive[i/3]=0
          lo=Math.min(lo,start);hi=Math.max(hi,end)
        }
        continue
      }
      const m=pose.matrices,k=id*12
      const a=m[k],b=m[k+1],c=m[k+2],d=m[k+3],e=m[k+4],h=m[k+5],
        j=m[k+6],l=m[k+7],r=m[k+8],s=m[k+9],t=m[k+10],u=m[k+11]
      for(let w=start;w<end;w+=3){
        const x=rest[w],y=rest[w+1],z=rest[w+2]
        p[w]=a*x+b*y+c*z+d;p[w+1]=e*x+h*y+j*z+l;p[w+2]=r*x+s*y+t*z+u
        const X=src[w],Y=src[w+1],Z=src[w+2]
        normal[w]=a*X+b*Y+c*Z;normal[w+1]=e*X+h*Y+j*Z;normal[w+2]=r*X+s*Y+t*Z
      }
      alive[i/3]=1
      lo=Math.min(lo,start);hi=Math.max(hi,end);any=true
    }
    // A rewind may hide *all* pieces. The renderer will not upload the
    // cleared tail in that case. Preserve it until an actual GL upload,
    // including jumps directly from a late fracture to an earlier cut.
    if(hi>lo)for(const a of [pos,dir]){
      let start=lo,end=hi
      for(const old of a.updateRanges){
        start=Math.min(start,old.start);end=Math.max(end,old.start+old.count)
      }
      a.clearUpdateRanges();a.addUpdateRange(start,end-start);a.needsUpdate=true
    }
    o.visible=any
  }
  return {o,g,draw,pose,body,normal,p}
}

// A stone never bends across a boundary. Use a single palette entry for
// all vertices in that stone. The same transform must be present when a
// depth, contact or shadow override material replaces the main finish.
function rigidSkin(parent,g,material,pose,body,list){
  const index=new Uint16Array(body.length*4),weight=new Uint8Array(body.length*4)
  for(let i=0;i<body.length;i++){
    index[i*4]=body[i]
    weight[i*4]=255
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(index,4))
  g.setAttribute('skinWeight',new T.BufferAttribute(weight,4,true))
  const bones=Array.from({length:pose.count},()=>new T.Bone())
  const o=new T.SkinnedMesh(g,material)
  const rig=new T.Skeleton(bones)
  o.bindMode=T.DetachedBindMode
  o.bind(rig,new T.Matrix4())
  o.castShadow=o.receiveShadow=true;o.frustumCulled=false
  o.boundingSphere=new T.Sphere(new T.Vector3(),700)
  let dirty=true,last=-1,ceiling=null
  const flush=rig.update.bind(rig)
  rig.update=()=>{if(dirty){flush();dirty=false}}
  const build=material.onBeforeCompile
  material.onBeforeCompile=(shader,r)=>{
    build.call(material,shader,r)
    shader.vertexShader=shader.vertexShader
      .replace('#include <skinbase_vertex>','#ifdef USE_SKINNING\nmat4 boneMatX=getBoneMatrix(skinIndex.x);\n#endif')
      .replace('#include <skinnormal_vertex>','#ifdef USE_SKINNING\nobjectNormal=mat3(boneMatX)*objectNormal;\n#endif')
      .replace('#include <skinning_vertex>','#ifdef USE_SKINNING\ntransformed=(boneMatX*vec4(transformed,1.)).xyz;\n#endif')
  }
  parent.add(o)
  const collapsed=new T.Matrix4().makeScale(0,0,0)
  function draw(frame,mask,gap=null,cursors=null){
    if(!cursors&&last===frame&&!mask&&ceiling===gap)return
    last=cursors?-1:frame;ceiling=gap;pose.sample(frame,cursors,gap)
    let visible=false
    for(let j=0;j<list.length;j+=3){
      const i=list[j],m=bones[i].matrixWorld
      if(!pose.active[i]||mask&&!mask(i,j/3))m.copy(collapsed)
      else{pose.matrix(i,m);visible=true}
    }
    o.visible=visible;dirty=true
  }
  return {o,g,body,pose,draw,dispose(){rig.dispose()}}
}

// Smooth high-curvature edge response without introducing fine bevel
// geometry at every convex interface. Internal triangulation edges do not
// contribute. Values are actual distances in material-space millimetres.
export function edgeField(data,minAngle=.04,round=false){
  const p=data.vertices,out=new Float32Array(p.length)
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),u=a.clone(),v=a.clone()
  const vertex=i=>Math.round(p[i]*4e3)+','+Math.round(p[i+1]*4e3)+','+Math.round(p[i+2]*4e3)
  for(let z=0;z<data.bodies.length;z+=3){
    const end=(data.bodies[z+1]+data.bodies[z+2])*3
    const edges=new Map()
    for(let k=data.bodies[z+1]*3;k<end;k+=9){
      a.fromArray(p,k);b.fromArray(p,k+3);c.fromArray(p,k+6)
      u.subVectors(b,a);v.subVectors(c,a);u.cross(v)
      const area=u.length()
      u.normalize()
      for(let j=0;j<3;j++){
        const x=k+((j+1)%3)*3,y=k+((j+2)%3)*3
        const s=vertex(x),t=vertex(y),key=s<t?s+'|'+t:t+'|'+s
        const other=edges.get(key)
        if(other){
          if(u.dot(other.n)>1.-minAngle||round&&data.tag[k+1]&&data.tag[other.k+1]){
            for(let i=0;i<3;i++)out[k+i*3+j]=out[other.k+i*3+other.j]=655
            continue
          }
        }else edges.set(key,{k,j,n:u.clone()})
        out[k+j*3+j]=area/Math.max(.00001,v.fromArray(p,x).distanceTo(a.fromArray(p,y)))
      }
    }
  }
  return out
}
