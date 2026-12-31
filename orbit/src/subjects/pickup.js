import {T,random,clamp,smooth,TAU} from '../../../src/core.js'
import {travel} from '../physics/closure.js'
import {praline} from './praline.js'

// Trace the top of the filling immediately before the ram is withdrawn.
// Only patches close to the outer lip, and in reach of the steel, can
// produce hanging paste. Both ends are indexed in the contact pose, so
// revisiting a frame reconstructs the same fracture and the same smears.
export function contactPatches(d){
  const {meta:m,stock,paste,tables,clock}=d
  const {bottom,stock:H,state}=travel(d)
  const N=stock.length/4,R=m.die
  const {shape,scale:[sx,sy,sz]}=tables.paste
  const k=Math.min(shape[0]-1,Math.round((bottom/clock[4]-m.start)/m.interval))
  const P=state(bottom,H,0,true)
  const sites=[],rng=random(47139+m.seed)
  for(let j=0,a=3*k*N;j<N;j++,a+=3){
    const x=paste[a]*sx,z=paste[a+2]*sz,y=paste[a+1]*sy
    const r=Math.hypot(x,z),size=stock[4*j+3],q=clamp(y/H)
    const rho=r*(1.+P.flow*P.spread*(.58+.39*q+.19*q*(1.-q)))
    const inset=R-rho
    if(inset<-.36||inset>4.3||y+size*1.46<H)continue
    const weight=(1.-.17*Math.abs(inset-1.28))*clamp(1.-(H-y-size)/size)
    const score=weight*rng(.25,1.14)
    const width=size*rng(.522,1.584)
    const angle=Math.atan2(z,x)
    sites.push({angle,size,x,z,weight,width,score,rho,y,seed:rng(0.,TAU),
      split:rng(.297,.712),lean:rng(-1.29,1.29),wobble:rng(.37,1.21),
      length:width*rng(1.91,3.79)+rng(.34,1.32),reach:rng(.12,.67)})
  }
  sites.sort((a,b)=>b.score-a.score)
  const patches=[]
  for(const p of sites){
    if(p.score<.289)break
    if(patches.some(q=>2.*R*Math.abs(Math.sin((q.angle-p.angle)*.5))<2.16*(p.width+q.width)))continue
    patches.push(p)
    if(patches.length===(m.white?11:10))break
  }
  return {patches,bottom}
}

// A bridge necks under traction before parting near its thinnest point.
// The tip on the lifted face travels with the tool, the lower tip slumps.
// The two halves share their fracture ring until the neck is released.
export function pickup(stage,d){
  const {patches,bottom}=contactPatches(d)
  const {meta:m}=d
  const radial=26,height=18,count=patches.length
  const g=new T.BufferGeometry(),stride=(height+1)*radial
  const point=new Float32Array(count*2*stride*3)
  const marker=new Float32Array(point.length)
  const index=[]
  for(let j=0;j<2*count;j++)for(let v=0;v<height;v++)for(let h=0;h<radial;h++){
    const a=j*stride+radial*v+h,b=j*stride+radial*v+(h+1)%radial
    if(j%2)index.push(a,b,a+radial,b,b+radial,a+radial)
    else index.push(a,a+radial,b,b,a+radial,b+radial)
  }
  g.setIndex(index)
  const pos=new T.BufferAttribute(point,3).setUsage(T.DynamicDrawUsage)
  const rest=new T.BufferAttribute(marker,3)
  g.setAttribute('position',pos);g.setAttribute('marker',rest)
  const mat=praline(stage,m.white)
  mat.side=T.DoubleSide
  const o=new T.Mesh(g,mat)
  // The mesh is already in final working coordinates and must not run
  // through the general press surface transform a second time.
  o.userData.fixture=true
  o.frustumCulled=false
  o.receiveShadow=true;o.castShadow=true
  o.visible=false;o.name='Nut paste on the lip'
  stage.rig.piece.add(o)
  return (s,w)=>{
    const p=s.finishStroke
    const on=w.stage.rig.head.visible&&p.closure>.99&&s.t>=bottom&&p.release>.015
    o.visible=!!on
    if(!on)return
    const gap=p.clearance,r=m.die
    let i=0
    for(const a of patches){
      const {angle,size,seed,length,split,width}=a
      const co=Math.cos(angle),si=Math.sin(angle)
      const base=Math.min(gap-.01,Math.max(.007,(1.-p.set)*(a.y+a.size*.42)))
      const linger=s.live?.drain||0
      const h=gap-base
      const draw=clamp(h/length)
      const ripe=smooth(.461,1.,draw)
      const breakaway=smooth(length,length+Math.max(.636,length*.52),h)
      const wet=smooth(.015,.57,p.release)
      const band=width*wet
      const thin=1./Math.sqrt(1.+1.66*draw)
      const radius=Math.min(r-1.436,a.rho+.597)
      for(let side=0;side<2;side++){
        const part=(side?1.-split:split)
        const free=side?width*(.19+.518*a.reach):width*(.35+.632*a.reach)
        const span=Math.min(h,length)*part*(1.-breakaway)+free*breakaway
        const settle=side?Math.min(.503,.269*width)*breakaway*(1.-Math.exp(-Math.max(0,h-length)*.046-linger*.72)):0
        for(let j=0;j<=height;j++){
          const u=j/height,along=side?1.-part*u:part*u
          const v=Math.sin(along*Math.PI)
          const peel=.164*Math.sin(along*5.93+seed)+.058*Math.sin(along*11.24+2.4*seed)
          const radiusHere=radius+(1.-along)*(.873+width*.41)+v*width*peel
          const off=width*(a.lean*along+.17*v*Math.sin(seed+along*4.31))
          const axis=side?gap+.236*(1.-u)-(span+settle)*u:base*(.105+.895*u)+span*u
          const foot=Math.pow(1.-u,1.861)
          const neck=(1.-ripe)*(1.-.91*breakaway)
          // Once broken the torn lip retracts into a low rounded smear.
          // The free end leans sideways as the neck recoils.
          const cap=Math.sqrt(Math.max(.0,1.-u*u))
          const shear=(side?1.:-1.)*breakaway*band*(1.-foot)
          const roll=.77+.26*Math.sin(seed+u*1.77)
          const flat=breakaway*(side?.96:.791)
          const section=band*((1.-flat)*(foot*(1.13-.537*neck)+thin*neck*.675)
                +flat*cap*(.71*roll+.46*foot))
          for(let k=0;k<radial;k++,i+=3){
            const t=k*TAU/radial,c=Math.cos(t),b=Math.sin(t)
            const scratch=.16*Math.sin(3.*t+seed+along*1.31)+.08*Math.cos(t*5.-4.*along+seed)
            const shape=section*(1.+scratch+.064*Math.cos(t+seed)*a.wobble)
            const alongR=radiusHere+(.836+.117*flat)*c*shape+shear*.217*peel
            const across=off+(1.315+flat*(.62+.68*a.wobble))*b*shape+shear*(.171+.47*a.lean)
            const ripple=Math.min(.146,.184*shape)*Math.sin(seed+2.*t+2.76*along)*(v+.561*flat)
            point[i]=alongR*co-across*si
            point[i+1]=Math.max(.001,axis+ripple)
            point[i+2]=alongR*si+across*co
            marker[i]=a.x+width*(.641*c*co-b*si)
            marker[i+1]=a.y+along*size*1.37
            marker[i+2]=a.z+width*(.641*c*si+b*co)
          }
        }
      }
    }
    rest.needsUpdate=pos.needsUpdate=true
    g.computeVertexNormals()
  }
}
