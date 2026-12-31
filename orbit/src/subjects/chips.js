import {T,mesh,clamp,smooth,torus,group,lathe,cyl} from '../../../src/core.js'
import {rigidBodies} from './fragments.js'
import {finish} from './matter.js'
import {macro} from './common.js'
import {socketTool} from '../../../src/rig/machine.js'
import {crumbs} from './flake.js'

function cooked(stage,{meta,fried,light}){
  const age={value:0}
  const side=fried.meta.side
  const field=new T.DataTexture(fried.atlas,side,side,T.RGBAFormat,T.UnsignedByteType)
  field.generateMipmaps=true
  field.wrapS=field.wrapT=T.RepeatWrapping
  field.magFilter=T.LinearFilter
  field.minFilter=T.LinearMipmapLinearFilter
  field.anisotropy=4
  field.needsUpdate=true
  const material=finish(stage,'fried-saddle-shell-v3',{
    options:{ior:1.446,specularIntensity:.41,clearcoat:.061,clearcoatRoughness:.572},
    uniforms:{frying:{value:field},availability:{value:light?1:0},separation:age,quantity:{value:meta.layers},paprika:{value:meta.flavor?1:0}},
    attributes:'attribute float blocked; attribute vec3 crumb;attribute vec4 shade;',
    varyings:'varying float visibility; varying vec3 dry; varying vec4 crust;',
    vertex:'visibility=blocked;dry=crumb;crust=shade;',
    library:`
      uniform highp sampler2D frying;uniform float availability;uniform float paprika;uniform float separation;uniform float quantity;
      float grittyHash(float s){return fract(sin(s*381.78+41.25)*183.64);}
    `,
    paint:`
      vec3 p=dry;
      vec3 q=mat3(.864,.165,-.476,-.098,.986,.13,.494,-.069,.867)*p;
      float batch=grittyHash(crust.x);
      float lip=crust.z;
      float inside=smoothstep(1.42,1.82,crust.y);
      float side=smoothstep(.37,.75,crust.y);
      vec2 st=(p.xz+vec2(13.948*crust.x+crust.w*18.734,31.612*crust.x-crust.w*9.941))/54.72;
      vec4 roast=texture(frying,st+vec2(.5/1152.));
      vec4 crumb=matter(q*1.393);
      vec4 coarse=matter(q*.263);
      vec4 fine=grit(q*3.284);
      vec4 micro=grit(q*7.447);
      float puff=smoothstep(.461,.919,roast.x);
      float toast=clamp((roast.g-.241)*1.384+.191*lip+.247*(batch-.414)+.17*coarse.a,0.,1.);
      float shell=1.-side;
      float porous=mix(roast.z,smoothstep(.694,.946,micro.x*.672+fine.g*.54),side);
      float deposit=mix(roast.a,clamp(.126+.206*micro.b+.094*coarse.g,0.,1.),side);
      float freckles=smoothstep(.834,.947,deposit+.095*crumb.z);
      float seasoning=smoothstep(.296,.594,deposit+.136*(coarse.g-.4));
      float crystal=smoothstep(.793,.994,deposit+.098*micro.x);
      float pepper=smoothstep(.806,.923,crumb.a*.784+fine.r*.391)*seasoning;
      vec3 straw=vec3(.906,.656,.248), gold=vec3(.821,.408,.079);
      vec3 fried=mix(straw,gold,toast);
      fried=mix(fried,vec3(.429,.162,.018),.624*smoothstep(.573,.952,toast)+.233*lip);
      float spice=clamp(.156+.553*seasoning+.666*deposit+.248*coarse.y-.105*lip,0.,1.);
      fried=mix(fried,vec3(.756,.127,.021),paprika*spice);
      fried=mix(fried,vec3(.243,.029,.006),paprika*(.43*freckles+.172*seasoning));
      fried=mix(fried,vec3(.109,.064,.014),.669*pepper*paprika);
      vec3 centre=mix(vec3(.541,.241,.089),vec3(.976,.728,.345),.14+.74*crumb.x+.102*micro.b);
      fried=mix(fried,centre,.973*inside);
      fried*=.864+.132*micro.r+.121*fine.b+.056*puff-.347*porous;
      fried=mix(fried,vec3(.993,.907,.667),.774*crystal*(1.-.768*paprika)+.188*seasoning*(1.-paprika));
      diffuseColor.rgb*=fried;
      float surface=(roast.x-.5)*.367*shell-.088*porous+.046*crystal+
                 (.028+side*.152)*(micro.z-.5)+.115*side*(fine.b-.5);
      surfaceRough=.643+.14*micro.x+.121*inside-.145*puff-.22*crystal+.067*seasoning;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,surface);',
    post:`
      // Thin, porous edges transmit a small warm component of the key.
      float edgeGlow=(.012+.022*lip+.016*inside)*(1.-.27*toast);
      // Occlusion inside the narrow gap between nested shells.
      bool insideStack=crust.w>0.?crust.x<quantity-1.5:crust.x>.5;
      float nested=insideStack?mix(.404,1.,clamp(.73*lip+.22*side+.03,0.,1.)):1.;
      if(availability<.5)outgoingLight*=mix(nested,.934,separation);

      float blocked=min(.995,visibility);
      float occl=1.-blocked;
      float red=.138+.862*occl*sqrt(occl);
      outgoingLight*=mix(vec3(1.),vec3(red,red*(1.-.242*blocked),red*(1.-.493*blocked)),availability);
      outgoingLight+=fried*vec3(1.2,.837,.423)*(.011+.009*lip+.019*inside)*mix(1.,.42,blocked);

    `
  })
  return {material,age,field}
}
import wafer from '../../geometry/crisps.wasm'
import {between} from '../source.js'
let film
function shells(parent,data,material){
  const {panels,surface,skinNormal,joins,pore,tables,meta,light}=data
  const body=rigidBodies(data),count=body.count
  const sites=light?.meta.sites||0,n=surface.length/3
  film??=new WebAssembly.Module(wafer)
  const w=new WebAssembly.Instance(film).exports
  if(!w.init(n,joins.length/2,count,sites,meta.die)||light&&light.meta.points!==n)
    throw Error('薯片表面和光照数据版本不一致')
  const view=(k,type,size)=>new type(w.memory.buffer,w.slot(k),size)
  const rest=view(0,Float32Array,n*3),norm=view(1,Float32Array,n*3)
  for(let i=0;i<n*3;i++){
    rest[i]=surface[i]*tables.surface.scale
    norm[i]=skinNormal[i]*tables.skinNormal.scale
  }
  const matrix=view(4,Float32Array,count*12),thick=view(5,Float32Array,count)
  view(6,Uint32Array,count*3).set(panels)
  view(7,Uint32Array,joins.length).set(joins)
  if(light)view(8,Uint32Array,n*3).set(light.sites)
  const a=view(9,Uint8Array,sites),b=view(10,Uint8Array,sites)
  // The rim can cut through a triangle even if all its vertices clear
  // the shoe. Extra vertices carry the same baked grain, colour and AO.
  const extra=73728
  if(!w.topology(data.facets.length,extra))throw Error('Unsupported potato chip topology')
  view(12,Uint32Array,data.facets.length).set(data.facets)
  const parentIdx=view(14,Uint32Array,2*extra),fraction=view(15,Float32Array,extra)
  const g=new T.BufferGeometry()
  const moving=(name,k,size)=>{
    const item=new T.BufferAttribute(view(k,Float32Array,(n+extra)*size),size).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,item)
    return item
  }
  const pos=moving('position',2,3),normal=moving('normal',3,3),blocked=moving('blocked',11,1)
  const crumb=new Float32Array((n+extra)*3),shade=new Int16Array((n+extra)*4)
  for(let i=0;i<3*n;i++)crumb[i]=data.crumb[i]*tables.crumb.scale
  shade.set(data.shade)
  g.setAttribute('crumb',new T.BufferAttribute(crumb,3).setUsage(T.DynamicDrawUsage))
  g.setAttribute('shade',new T.BufferAttribute(shade,4).setUsage(T.DynamicDrawUsage))
  const indices=view(13,Uint32Array,data.facets.length+extra*3)
  g.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage))
  let previous=0
  function refine(count){
    if(count<0)throw Error('Chip contact exceeds mesh capacity')
    for(let i=0;i<count;i++){
      const x=parentIdx[i*2],y=parentIdx[i*2+1],t=fraction[i],z=n+i
      for(let j=0;j<3;j++)crumb[3*z+j]=crumb[3*x+j]+t*(crumb[3*y+j]-crumb[3*x+j])
      for(let j=0;j<4;j++)shade[4*z+j]=Math.round(shade[4*x+j]+t*(shade[4*y+j]-shade[4*x+j]))
    }
    g.userData.liveVertices=n+count
    g.setDrawRange(0,data.facets.length+3*count)
    if(count||previous)g.index.needsUpdate=true
    previous=count
    if(count){
      for(const attr of [g.attributes.crumb,g.attributes.shade]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(n*attr.itemSize,count*attr.itemSize)
        attr.needsUpdate=true
      }
      blocked.needsUpdate=true
    }
  }
  g.boundingSphere=new T.Sphere(new T.Vector3(0,34,0),248)
  const o=mesh(parent,g,material)
  o.frustumCulled=false
  const hide=new T.Mesh(g,new T.MeshBasicMaterial({colorWrite:false,side:material.side}))
  hide.frustumCulled=false;hide.renderOrder=-3;parent.add(hide)
  const cursors=new Float64Array(count)
  let last=-1,gap=-1,slot=-1,epoch=-1,set=-1
  const draw=s=>{
    let u=s.i
    const revision=s.detached?.version??-1
    if(last===u&&gap===s.shoe&&epoch===revision&&set===s.seating.set)return
    gap=s.shoe;set=s.seating.set
    if(last!==u||epoch!==revision){
      epoch=revision
      cursors.fill(u)
      let free=false
      if(s.detached){
        for(let j=0;j<count;j++){
          const t=s.detached.part[j]
          if(t<0||Math.abs(t-s.t)<1e-7)continue
          cursors[j]=Math.min(t*meta.sampleHz,tables.motion.shape[0]-1)
          free=true
        }
      }
      body.sample(u,free?cursors:null)
      matrix.set(body.matrices)
      for(let i=0;i<count;i++){
        const low=cursors[i]|0,high=Math.min(tables.motion.shape[0]-1,low+1),t=cursors[i]-low
        thick[i]=(pore[low*count+i]*(1.-t)+pore[high*count+i]*t)/65535
      }
      if(light){
        const [l,h,z]=between(light.frames,u)
        if(slot!==l){
          a.set(light.blocked.subarray(l*sites,(l+1)*sites))
          b.set(light.blocked.subarray(h*sites,(h+1)*sites))
          slot=l
        }
        if(free&&light.spans){
          for(let j=0;j<count;j++){
            if(cursors[j]===u)continue
            const [f,g,q]=between(light.frames,cursors[j])
            const base=light.spans[j*2],n=light.spans[j*2+1]
            for(let k=base;k<base+n;k++)a[k]=b[k]=Math.round(light.blocked[f*sites+k]*(1.-q)+light.blocked[g*sites+k]*q)
          }
          slot=-1
        }
        w.light(z)
        blocked.needsUpdate=true
      }
      last=u
    }
    refine(w.pose(gap,s.t<meta.first?.387:.295,set))
    pos.needsUpdate=normal.needsUpdate=true
  }
  return {draw,hide}
}
// Straight punch with an extended shank. A loose flake pressing into
// the side of the shoe must not pass through the wider socket above it.
function sampler(stage,r){
  const {head,m}=stage.rig
  const tool=group(head)
  const h=r<34?34.68:25.31
  const b=.438
  const arc=Array.from({length:9},(_,i)=>{
    const a=i*Math.PI/16
    return [r-b+b*Math.sin(a),b-b*Math.cos(a)]
  })
  lathe(tool,[[0,0],...arc,[r,h-4.6],[r-.239,h-4.17],
    [r-.226,h-2.57],[r,h-2.33],[r,h-.69],[r-.292,h-.31],[r-.671,h],[0,h]],m.lathe,0,0,0,184)
  torus(tool,r-.211,.069,m.black,h-3.22)
  torus(tool,r-.042,.091,m.black,h*.47)
  torus(tool,r-.029,.06,m.zinc,h*.47-.607)
  const grip=(r<34?.702:.687)*r
  cyl(tool,grip,h*.51,m.barrel,0,h*1.25,0,156)
  socketTool(tool,m,h*1.49,grip-.16,r<34?46:56,97.63)
}
export function makeChips(stage,data){
  const {meta}=data,piece=stage.rig.piece
  sampler(stage,meta.die)
  const {size}=data.grease.meta
  const steel=new T.DataTexture(data.grease.contact,size,size,T.RGBAFormat,T.UnsignedByteType)
  steel.generateMipmaps=true;steel.minFilter=T.LinearMipmapLinearFilter;steel.magFilter=T.LinearFilter
  steel.needsUpdate=true
  stage.mineral.layer.value=steel
  stage.mineral.tint.value.set(meta.flavor?0xda7931:0xf2c15e)
  const tone=cooked(stage,data)
  const render=shells(piece,data,tone.material)
  const code=meta.flavor?[0xe79547,0xffdd9a,0xc75123,0xe26f35]:[0xffdd8c,0xf5bc5f,0xe5ac4e,0xffe59d]
  const scatter=crumbs(piece,data,code)
  const wide=meta.die>34
  const release=meta.events.find(e=>e.kind==='release').t
  const before=macro({width:wide?181:169,end:wide?189:182,y:meta.height*.519,low:wide?8.83:11.59,
    pitch:.146,final:wide?.074:.103,yaw:wide?-.723:.612,turn:wide?-.424:.387,near:22,distance:560,range:[.69,release-.227]})
  const after=macro({width:wide?236:182,end:wide?253:219,y:wide?8.83:11.59,low:7.3,pitch:wide?.074:.103,
    final:wide?.568:.487,yaw:wide?-.424:.387,turn:wide?-.671:.66,near:17,distance:560,range:[release,release+1.191]})
  const shot=s=>{
    if(s.t>=release)return after(s)
    const lens=before(s)
    if(wide){
      const spread=smooth(2.765,3.661,s.t)
      lens.lens=36*560/(36*560/lens.lens+47*spread)
    }
    return lens
  }
  return {shot,height:meta.height,radius:71,headRadius:meta.die,minWidth:.507,
    indirect(enabled){render.hide.visible=!enabled},
    dispose(){
      tone.field.dispose()
      stage.mineral.layer.value=null;stage.mineral.mix.value.set(0,0)
      steel.dispose()
    },
    draw(s){
      stage.mineral.mix.value.set(-.767,s.i/data.tables.motion.shape[0])
      tone.age.value=clamp((s.t-meta.first-.04)/2.76)
      render.draw(s);scatter(s.t,s.detached?.fines,s)
    }}
}
