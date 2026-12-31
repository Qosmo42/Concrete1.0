import {T,mesh,clamp,smooth,random} from '../../../src/core.js'
import {finish} from './matter.js'
import {bladeEdge} from '../physics/splitting.js'

const {cos,sin,min,max,abs,exp,sqrt,PI}=Math
const stations=5,steps=3,vertices=stations*steps
function fringe(stage,d){
  const count=d.tables.strands.shape[0]*2
  const g=new T.BufferGeometry()
  const pos=new Float32Array(count*vertices*3)
  const variations=new Float32Array(count*vertices*3)
  const index=new Uint32Array(count*(stations-1)*steps*6)
  const rnd=random(d.meta.seed*453+441)
  for(let a=0,t=0;a<count;a++){
    const light=rnd(.507,1.113)*rnd(.87,1.16),sun=rnd(0,1)
    for(let j=0;j<stations;j++)for(let k=0;k<steps;k++){
      const row=(a*stations+j)*steps,i=row+k,z=row+(k+1)%steps
      variations[3*i]=light;variations[3*i+1]=j/(stations-1);variations[3*i+2]=sun
      if(j===stations-1)continue
      index[t++]=i;index[t++]=z;index[t++]=i+steps
      index[t++]=z;index[t++]=z+steps;index[t++]=i+steps
    }
  }
  g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage))
  g.setAttribute('shade',new T.BufferAttribute(variations,3))
  g.setIndex(new T.BufferAttribute(index,1))
  g.boundingSphere=new T.Sphere(new T.Vector3(0,44,0),260)
  const opening={value:0}
  const mat=finish(stage,'axial-strands',{
    metal:0,rough:.872,options:{side:T.DoubleSide,flatShading:true},
    uniforms:{aperture:opening},library:'uniform float aperture;',
    attributes:'attribute vec3 shade;',
    varyings:'varying vec3 depthOfTone;',
    vertex:'depthOfTone=shade;',
    paint:`
      float fade=depthOfTone.y;
      vec3 pale=vec3(.914,.697,.404);
      vec3 honey=vec3(.369,.173,.053);
      float wine=.164+.541*depthOfTone.z+.294*fade;
      diffuseColor.rgb=mix(honey,pale,wine)*depthOfTone.x*(.291+.626*smoothstep(.02,.63,fade))*(.499+.501*aperture);
    `
  })
  const obj=mesh(stage.rig.piece,g,mat)
  obj.frustumCulled=false
  return {obj,pos,g,opening}
}

function bridge(d,sectors,k){
  const {meta:m,strands:r}=d
  const index=r[k],n=m.blocks.length
  const a=sectors[index],b=sectors[(index+n-1)%n]
  const cell=(s,side,y,u)=>3*(s.model.layout[side].at+s.model.layout[side].m*y+u)
  const p=cell(a,3,r[k+1],r[k+2]),q=cell(b,4,r[k+3],r[k+4])
  const u=a.model.base,v=b.model.base
  const x=v[q]-u[p],y=v[q+1]-u[p+1],z=v[q+2]-u[p+2]
  const angle=(m.white?0:-PI*.5)+index*2*PI/n
  const surfaceX=sin(angle),surfaceZ=-cos(angle)
  const L=Math.hypot(x,y,z)
  const tilt=clamp(y/L,.42,1.)
  return {a,b,p,q,x,y,z,tilt,L,surfaceX,surfaceZ,birth:r[k+5],part:r[k+6],width:r[k+7],
    section:r[k+8],breakaway:r[k+9],time:r[k+10],twist:r[k+11],angle:k*.5712}
}

function point(a,p,dest){
  const x=a.model.g.attributes.position.array
  const t=a.block.matrix.elements
  const u=x[p],v=x[p+1],w=x[p+2]
  dest[0]=t[0]*u+t[4]*v+t[8]*w+t[12]
  dest[1]=t[1]*u+t[5]*v+t[9]*w+t[13]
  dest[2]=t[2]*u+t[6]*v+t[10]*w+t[14]
}
export function bast(stage,d,logs){
  const m=d.meta
  const items=[]
  for(let j=0;j<d.strands.length;j+=12)items.push(bridge(d,logs.sectors,j))
  // Sorting by appearance allows a fixed draw range. Appearance time is
  // obtained from the aperture at the actual anchor positions.
  items.sort((a,b)=>a.birth-b.birth)
  const {obj,pos,g,opening}=fringe(stage,d)
  const A=new Float64Array(3),B=A.slice()
  let count=0
  const C=[1,-.5,-.5],S=[0,.866025404,-.866025404]
  function filament(o,first,release,f,age){
    const s=first?o.a:o.b
    const start=first?A:B,other=first?B:A
    const sign=first?1:-1
    const t=s.block.matrix.elements
    const portion=first?o.section:1.-o.section
    const ax=other[0]-start[0],ay=other[1]-start[1],az=other[2]-start[2]
    const wave=age>0?Math.sin(age*375.)*Math.exp(-age*16.7):0
    const rise=sign*o.breakaway*(.86+.21*wave)
    const bulge=.29*o.L*(o.twist-.316)*sign
    const u=o.x*portion*sign*.326+o.surfaceX*rise-bulge*o.surfaceZ
    const v=o.y*portion*sign*(.894+.13*o.twist)
    const w=o.z*portion*sign*.326+o.surfaceZ*rise+bulge*o.surfaceX
    const a=(t[0]*u+t[4]*v+t[8]*w),b=(t[1]*u+t[5]*v+t[9]*w),c=(t[2]*u+t[6]*v+t[10]*w)
    const dx=portion*ax*(1.-release)+a*release
    const dy=portion*ay*(1.-release)+b*release
    const dz=portion*az*(1.-release)+c*release
    const length=sqrt(dx*dx+dy*dy+dz*dz+.000000001)
    const lx=dx/length,ly=dy/length,lz=dz/length
    const horizontal=abs(ly)>.833
    const inv=1./Math.sqrt(horizontal?lz*lz+ly*ly:lx*lx+lz*lz)
    const ex=horizontal?0:-lz*inv,ey=horizontal?-lz*inv:0,ez=(horizontal?ly:lx)*inv
    const fx=ly*ez-lz*ey,fy=lz*ex-lx*ez,fz=lx*ey-ly*ex
    const slack=(.179+.621*o.twist)*min(length,7.)*.297
    const bend=slack*(1.-.69*release)
    const width=o.width*.888*smooth(0,.016,f.t-o.birth)
    const yTool=f.gap,uSign=s.block.u,vSign=s.block.v
    const from=count
    let peak=0
    for(let j=0;j<stations;j++){
      const q=j/(stations-1)
      const curve=4.*q*(1.-q)
      const a=bend*curve
      const b=a*(.367+.33*sin(o.angle+q*6.))
      const radius=width*(1.-(.149+.801*release)*q**2)
      const x=start[0]+q*dx+ex*a+fx*b,y=start[1]+q*dy+ey*a+fy*b,z=start[2]+q*dz+ez*a+fz*b
      for(let l=0;l<steps;l++){
        const cx=radius*C[l],cz=.542*radius*S[l]
        let X=x+cx*ex+cz*fx,Y=y+cx*ey+cz*fy,Z=z+cx*ez+cz*fz
        peak=max(peak,Y)
        if(Y>yTool-.01){
          const w=bladeEdge(m,max(0,Y-yTool))+.0031
          if(abs(Z)<m.width+.17)X=uSign*max(w,X*uSign)
          if(m.white&&abs(X)<m.width+.17)Z=vSign*max(w,Z*vSign)
        }
        pos[count++]=X
        pos[count++]=max(.00017,Y)
        pos[count++]=Z
      }
    }
    // The blade has a finite tip. Adjacent vertices below it contribute
    // to the same triangle. Constrain a full ring beyond the crossing to
    // the same side of the support line as the upper station.
    if(peak>yTool&&f.t<m.start+.124){
      for(let j=from;j<count;j+=3){
        const h=pos[j+1]-yTool
        if(h<-abs(dy)/(stations-1)-2.6*width-.61)continue
        const r=m.lead+.006+max(0.,h)*m.ratio
        pos[j]=uSign*max(pos[j]*uSign,r)
        if(m.white)pos[j+2]=vSign*max(pos[j+2]*vSign,r)
      }
    }
  }
  let last=-1,lastGap=-1
  return f=>{
    if(last===f.t&&f.free&&lastGap===f.gap)return
    lastGap=f.gap
    last=f.t;count=0
    for(const o of items){
      if(f.t<=o.birth)break
      point(o.a,o.p,A);point(o.b,o.q,B)
      const age=f.t-o.part
      const release=smooth(0,o.time,age)
      filament(o,true,release,f,age)
      filament(o,false,release,f,age)
    }
    opening.value=smooth(m.start-.019,m.start+.071,f.t)
    obj.visible=count>0
    g.setDrawRange(0,count/(vertices*3)*(stations-1)*steps*6)
    g.attributes.position.needsUpdate=true
  }
}
