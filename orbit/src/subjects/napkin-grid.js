import {T,clamp,TAU,random,smooth} from '../../../src/core.js'
import {between} from '../source.js'
import wasm from '../../geometry/pleat.wasm'
import {modalFields} from '../recovery.js'
let module

function registration(meta){
  const v=[],ink=[],paper=[],index=[],colors=new T.Color(),w=meta.width*.5
  const current=()=>v.length/6
  const rand=random(meta.seed*3193+771)
  let j,dx,dz,spin,a,b,tab
  function put(x,z,f,face,opening){
    const X=dx+a*x+b*z,Z=dz+a*z-b*x
    const u=clamp((j+f)*meta.L/meta.count,0,meta.L)
    // Folds on the next leaf keep the same long wavelength, with a
    // short, less correlated crease close to the free edge.
    const r=Math.hypot(X-meta.cx,Z)
    const az=Math.atan2(Z,X-meta.cx)
    const t=meta.bar?Z*.27:az*17.
    const phi=.076*r+u*.033+1.44*Math.sin(az*3-.651+.031*r)+.89*Math.sin(az*7+.931)+.238*Math.sin(az*13+.21*u)
    const wave=Math.sin(t+phi)
    const intensity=.68+.182*Math.sin(7*az+.038*r)+.16*Math.cos(11*az-u*.13)
    const fold=Math.pow(.5-.5*wave,3)
    const pleat=(.59*wave-.841*fold+.217*Math.sin((33/17)*t+.712*phi)+.211*Math.cos((8/17)*t+phi*.679))*intensity
    const ridge=.74*Math.sin(2*t+phi*2.16)+.39*Math.sin(29.*az+.123*r-u*.177)
    const fray=.114*Math.sin(x*.336+z*.641+j*.62)+.059*Math.sin(x*.76-z*.27+j*.71)+.022*Math.sin(2.18*x+1.241*z+.89*j)+.247*Math.sin(x*.092-z*.061+.172*j+.34*Math.cos(x*.24+j*.31))
    // Embed every napkin's own registration, fold and original sheet
    // coordinates. The shader never projects the print in screen space.
    const roll=(.633*Math.sin(X*.117+Z*.076+.57*j)+.359*Math.cos(.49*Z-.174*X+.4*j))
    const knob=smooth(.63*w,.981*w,Math.min(Math.abs(x),Math.abs(z)))
    const edge=smooth(.81*w,w,Math.max(Math.abs(x),Math.abs(z)))
    const fringe=roll*(knob*.42+edge*.178)+.133*Math.sin(Z*.076-X*.147+j*.24)
    v.push(X,Z,u,pleat,ridge,fray+fringe)
    ink.push(colors.r,colors.g,colors.b)
    paper.push(x,z,j+f,face,opening)
    return current()-1
  }
  function ring(size,k,div){
    const first=current(),s=w-size
    const corners=.503
    for(let side=0;side<4;side++)for(let i=0;i<div;i++){
      const t=i/div,raw=s*(2*t-1)
      const open=(side===1||side===2?1:0)
      const rho=.5*Math.sin(raw*.221+j*1.137+side*3.4)+.37*Math.cos(raw*.298-.652*j+side)
      const drift=Math.sin(raw*.095+j*.251+side*5.91)
      const f=shelves[k][1]+(.027*rho+.032*drift)*shelves[k][3]
      const off=shelves[k][2]
      const perturb=.043*Math.cos(.3*(side*div+i)+j*2)+.018*Math.cos(.77*i+1.72*side-j)
      const tooth=.09*Math.sin(.863*raw+j*.59)+.082*Math.cos(.31*raw+j)+.044*Math.sin(1.766*raw+j*4)
      const crown=.117*drift+.11*rho+.072*tab
      let normal=s+(crown+perturb+open*(tooth*.722+off))*shelves[k][3]
      let along=raw
      if(i===0){
        along+=corners*.38
        normal=s-corners*.38
      }
      const x=[along,normal,-along,-normal][side]
      const z=[normal,-along,-normal,along][side]
      put(x,z,f,shelves[k][3],open)
    }
    return first
  }
  function connect(p,q,count){
    for(let i=0;i<count;i++){
      const next=(i+1)%count
      index.push(p+i,p+next,q+i,q+i,p+next,q+next)
    }
  }
  // Cap the full sheet with matching perimeter samples. Use the actual
  // rim as the boundary of the interior so there is no T-junction at it.
  function cover(base,div,cols,inset,flip=false){
    const normal=div/cols
    const stride=cols+1
    const grid=new Int32Array(stride*stride)
    const z0=flip?.043:.957
    let c=current()
    for(let z=0;z<=cols;z++)for(let x=0;x<=cols;x++){
      let i
      if(z===0)i=base+normal*x
      else if(x===cols)i=base+div+normal*z
      else if(z===cols)i=base+div*3-normal*x
      else if(x===0)i=base+div*4-normal*z
      else i=put((w-inset)*(2*x/cols-1),(w-inset)*(1-2*z/cols),z0,0,0)
      grid[x+z*stride]=i
    }
    const tri=(a,b,c)=>flip?index.push(a,c,b):index.push(a,b,c)
    // In the sparse interior fan out to the dense outer edge, omitting
    // the peripheral cells with two subdivided segments.
    for(let z=0;z<cols;z++)for(let x=0;x<cols;x++){
      const k=z*stride+x,p=grid[k],q=grid[k+1],r=grid[k+stride],s=grid[k+stride+1]
      if(normal===1||x>0&&x<cols-1&&z>0&&z<cols-1){
        tri(p,q,s);tri(p,s,r);continue
      }
      const chain=[]
      const edge=(a,b,sub)=>{
        chain.push(a)
        if(sub)for(let i=1;i<normal;i++)chain.push(base+(a-base+i)%(4*div))
      }
      edge(p,q,z===0);edge(q,s,x===cols-1);edge(s,r,z===cols-1);edge(r,p,x===0)
      const start=chain.findIndex(i=>i>=c)
      for(let v=1;v+1<chain.length;v++)tri(chain[start],chain[(start+v)%chain.length],chain[(start+v+1)%chain.length])
    }
  }
  // At a cut edge, short shreds project above or curl back into
  // the fibre mat. Move both ends with the registered sheet.
  function fibres(){
    for(let i=0;i<49;i++){
      const side=i<20?1:i<34?2:i<43?0:3
      const u0=rand(-w+.71,w-.71),h0=rand(.13,.85)
      const tip=rand(-.21,.21),spread=rand(.077,.627),r=rand(.012,.037)
      const length=rand(-.743,.746),curve=rand(-.154,.183)
      const first=current()
      for(const t of [0,.52,1.])for(const sign of [-1,1]){
        const e=Math.sin(TAU*.5*t)
        const h=clamp(h0+t*tip+e*curve+sign*r*(1.12-.58*t),.057,.944)
        const normal=w+(-.19+(.34+spread)*t)+.124*e
        const tangent=u0+t*length+.131*e
        const x=[tangent,normal,-tangent,-normal][side]
        const z=[normal,-tangent,-normal,tangent][side]
        put(x,z,h,1.,2.)
      }
      const v=first
      index.push(v,v+2,v+1,v+1,v+2,v+3,v+2,v+4,v+3,v+3,v+4,v+5)
    }
  }
  const shelves=[
    // Setback, level through the folded leaf, split edge, fraction of cut.
    [4.57,.043,0,0],[.487,.039,.028,.211],[.034,.172,.188,.9],
    [-.099,.362,.026,1.],[-.138,.503,-.112,1.],[-.078,.661,.039,1.],
    [.011,.834,.143,.943],[.472,.965,.067,.241],[4.57,.957,0,0]
  ]
  for(j=0;j<meta.count;j++){
    const q=meta.sheets[j]
    colors.setHex(q[0]).multiplyScalar(q[5])
    dx=q[1]*1.377;dz=q[2]*1.147;spin=q[3]*1.232;tab=q[4]
    a=Math.cos(spin);b=Math.sin(spin)
    const top=j===meta.count-1
    const div=top?207:meta.bar?72:56
    let first,last
    for(let k=0;k<shelves.length;k++){
      const next=ring(shelves[k][0],k,div)
      if(k===0)first=next
      else connect(last,next,div*4)
      last=next
    }
    if(top)cover(last,div,div,4.57)
    else connect(last,first,div*4)
    // Top/bottom and the outer lips obstruct the interior from every
    // exterior orbit. Only the lowest interface needs a coarse bottom.
    if(j===0)cover(first,div,8,4.57,true)
    fibres()
  }
  const props=new T.InterleavedBuffer(new Float32Array(paper),5)
  const g=new T.BufferGeometry()
  g.setAttribute('color',new T.Float32BufferAttribute(ink,3))
  g.setAttribute('paper',new T.InterleavedBufferAttribute(props,3,0))
  g.setAttribute('fold',new T.InterleavedBufferAttribute(props,2,3))
  g.setIndex(index)
  return [g,new Float32Array(v)]
}
export function layers(d){
  const {meta,tables,drawIn,heights,contactTime}=d
  const [g,base]=registration(meta)
  module??=new WebAssembly.Module(wasm)
  const w=new WebAssembly.Instance(module).exports
  const n=base.length/6,faces=g.index.count/3
  const len=tables.heights.stride
  if(!w.init(meta.G,meta.levels,meta.width,meta.cx,meta.die,meta.fillet,+meta.bar,meta.height,n,faces))throw Error('纸层超过网格容量')
  const view=(k,type,size)=>new type(w.memory.buffer,w.slot(k),size)
  const recover=modalFields(w,d,['heights','drawIn'])
  const target=[0,1,2,3].map(k=>view(k,Uint16Array,len))
  view(4,Float32Array,base.length).set(base)
  view(5,Uint32Array,faces*3).set(g.index.array)
  const dynamic=(name,k,size)=>{
    const b=new T.BufferAttribute(view(k,Float32Array,n*size),size)
    g.setAttribute(name,b)
    return b.setUsage(T.DynamicDrawUsage)
  }
  const fields=[dynamic('position',6,3),dynamic('normal',7,3),dynamic('state',8,2)]
  g.boundingSphere=new T.Sphere(new T.Vector3(0,meta.height/2,0),151)
  let last=-1,prev=0,priorAge=0,version=-1
  return {geometry:g,update(s){
    const t=Math.max(contactTime[0],s.t)
    if(last===t&&prev===s.gap&&priorAge===s.recovery?.age&&version===s.version)return
    priorAge=s.recovery?.age;version=s.version
    last=t;prev=s.gap
    const [a,b,mix]=between(contactTime,t)
    for(let j=0;j<4;j++){
      const k=len*(j&1?b:a),table=j<2?heights:drawIn
      target[j].set(table.subarray(k,k+len))
    }
    w.frame(mix,s.gap,recover(s))
    for(const a of fields)a.needsUpdate=true
  }}
}
