import {T,mesh,TAU,PI,clamp,smooth} from '../../../src/core.js'
import {sugar} from './gelatine.js'

import {lineField,opticalField} from './nectar.js'
// Rotating material frame along each strand, transported from the inlet.
// Dye coordinates, skin irregularities and entrained air move with the
// original material. The number of visible rings grows with flow.
export function candyRopes(stage,root,data,probe){
  const {meta,dye,tables,reel,length}=data
  const [sheets,h,w]=tables.dye.shape
  const tex=new T.DataArrayTexture(dye,w,h,sheets)
  tex.wrapS=T.RepeatWrapping
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  const medium=opticalField(88,45,2.386,-4.62,.79)
  medium.outlet=meta.plate-meta.land
  const field=lineField(data,medium)
  const mat=sugar(stage,probe,tex,medium)
  const columns=52,sub=5,cap=11
  const maxRows=meta.ports.reduce((s,l)=>s+l.n*sub+cap+6,0)
  const max=3*maxRows*(columns+1)
  const p=new Float32Array(max),N=new Float32Array(max),c=new Float32Array(max),uv=new Float32Array(max)
  const indices=new Uint32Array(maxRows*columns*6)
  const geometry=new T.BufferGeometry()
  const add=(k,a)=>{
    const attr=new T.BufferAttribute(a,3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(k,attr)
    return attr
  }
  const buffers=[add('position',p),add('normal',N),add('sugarCoord',c),add('colour',uv)]
  const index=new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage)
  geometry.setIndex(index)
  const o=mesh(root,geometry,mat);o.frustumCulled=false;o.visible=false
  const maxSpan=Math.max(...meta.ports.map(l=>l.n))
  const curve=Array.from({length:maxSpan},()=>new T.Vector3())
  const centers=Array.from({length:maxSpan*sub+16},()=>new T.Vector3())
  const next=new Float32Array(centers.length),thickness=new Float32Array(centers.length)
  const temp=new T.Vector3(),dir=new T.Vector3(),smoothCenter=temp.clone()
  const across=temp.clone(),last=temp.clone(),cross=temp.clone()
  const q=new T.Quaternion()
  const table=Array.from({length:columns+1},(_,k)=>[Math.sin(k*TAU/columns),Math.cos(k*TAU/columns),k/columns])
  const base=meta.plate-meta.land
  let used=0,count=0,previous=-1,previousResponse=-1
  function band(l,center,D,U,V,radius,s,tip,axial,normal,join){
    const first=used/3
    const sc=l.r
    const scale=1.+.0077*Math.sin(.654*s+l.i)+.014*Math.cos(.179*s-1.49*l.i)
    const offset=.042*Math.sin(.157*s+l.i)
    const variation=smooth(0.,l.r*1.2,l.exitLength-s)
    const width=(1.-smooth(l.r*.93,l.r*1.92,center.y))*(.84+.16*Math.sin(s*.421+l.i))
    // Compression at the table and a slight longitudinal draw at the neck.
    // Dampen both before crossing the actual lip of the steel port.
    const draw=variation*(.024+.036*Math.sin(.124*s+1.145*l.i))*(1.-width)
    const yCenter=center.y-width*l.r*.076
    for(let j=0;j<=columns;j++){
      const [sa,ca,u]=table[j]
      const nx=U.x*sa+V.x*ca,ny=U.y*sa+V.y*ca,nz=U.z*sa+V.z*ca
      const crest=1.+variation*(scale-1.+.021*Math.sin(TAU*u*4+l.i+.076*s)+.0079*Math.cos(TAU*u*9.-.36*s)+offset*sa+.029*Math.cos(TAU*u*2+.102*s+2.1*l.i))
      const R=radius*crest*(1.-draw)
      const h=R*(1.+width*(.141+.023*Math.cos(.37*s)))
      let x=center.x+h*nx,y=yCenter+R*ny*(1.-width*.067),z=center.z+h*nz
      if(y<.006)y=.006
      if(y>base-.001){
        const d=Math.hypot(x-l.x,z-l.z)
        if(d>l.hole-.011)y=base-.001
        else y=Math.min(y,base+.243)
      }
      const start=used
      p[start]=x;p[start+1]=y;p[start+2]=z
      N[start]=nx*normal+D.x*axial;N[start+1]=ny*normal+D.y*axial;N[start+2]=nz*normal+D.z*axial
      uv[start]=u;uv[start+1]=(s+.008)/l.end;uv[start+2]=l.i
      c[start]=sa*sc*normal+13.44*l.i;c[start+1]=ca*sc*normal;c[start+2]=s-sc*tip
      used+=3
      if(j&&join){
        const a=first+j-1,b=a-columns-1
        indices[count++]=a;indices[count++]=a+1;indices[count++]=b
        indices[count++]=b;indices[count++]=a+1;indices[count++]=b+1
      }
    }
  }
  // Reconstruct the shoulder and compressed contact normals across the
  // UV wrap. The cap centre has a degenerate ring. Keep its axial normal.
  const stride=3*(columns+1),dS=temp.clone(),dU=temp.clone(),old=temp.clone()
  function shape(start){
    for(let k=start;k<used-stride;k+=stride){
      const lo=k===start?0:-stride
      for(let j=0;j<columns;j++){
        const i=k+3*j
        dS.fromArray(p,i+stride).sub(temp.fromArray(p,i+lo))
        dU.fromArray(p,k+3*((j+1)%columns)).sub(temp.fromArray(p,k+3*((j+columns-1)%columns)))
        old.fromArray(N,i)
        dS.cross(dU)
        if(dS.lengthSq()>.00000037){
          dS.normalize()
          if(dS.dot(old)<0)dS.negate()
          old.lerp(dS,.86).normalize().toArray(N,i)
        }
      }
      N.copyWithin(k+stride-3,k,k+3)
    }
  }
  function fit(l,t,L,age,amplitude,sag){
    const start=used+stride*2
    const m=Math.floor(t),hi=Math.min(tables.reel.shape[0]-1,m+1),f=t-m
    const step=tables.reel.shape[1]*3,unit=tables.reel.scale
    const n=Math.max(0,Math.min(l.n-2,Math.floor(L/l.ds)))
    for(let j=0;j<=n;j++){
      const a=m*step+3*(l.start+j),b=hi*step+3*(l.start+j)
      let x=reel[a],y=reel[a+1],z=reel[a+2]
      if(y===0){x=reel[b];y=reel[b+1];z=reel[b+2]}
      const v=curve[j]
      v.set((x+f*(reel[b]-x))*unit[0],(y+f*(reel[b+1]-y))*unit[1],(z+f*(reel[b+2]-z))*unit[2])
      const u=L-j*l.ds,w=smooth(0.,l.r*.926,u)
      v.set(l.x+w*(v.x-l.x),base-u+w*(v.y-base+u),l.z+w*(v.z-l.z))
    }
    if(sag>.00001||amplitude>.00001){
      const scale=L>0?Math.min(1,L/(base*.66)):0
      const length=Math.min(base-1,L)
      const omega=Math.sqrt(9810/Math.max(8,length))*(1.04+.083*Math.sin(1.32*l.i))
      const inertia=amplitude*Math.exp(-age*4.62)*Math.sin(omega*age)/omega
      const weight=scale*(.77+.179*Math.sin(1.762*l.i))
      const beta=.81*Math.sin(.733*l.i)
      for(let j=0;j<=n;j++){
        const a=m*step+3*(l.start+j),b=Math.max(0,m-2)*step+3*(l.start+j)
        const v=curve[j],depth=base-v.y
        const free=smooth(.85*l.r,2.43*l.r,depth)*smooth(l.r*1.19,l.r*3.1,v.y)
        if(!free)continue
        const u=clamp(depth/Math.max(L,.01))
        const rho=weight*free
        if(reel[b+1]&&Math.abs(inertia)>.000003){
          // 120 Hz key samples. Measure speed before the lever was
          // arrested. A new point arriving in a port has no history.
          v.x+=inertia*rho*clamp(60*unit[0]*(reel[a]-reel[b]),-55,55)
          v.y+=inertia*rho*clamp(60*unit[1]*(reel[a+1]-reel[b+1]),-69,69)
          v.z+=inertia*rho*clamp(60*unit[2]*(reel[a+2]-reel[b+2]),-55,55)
        }
        const sagging=sag*free*weight*(.21+.79*Math.min(1,u*1.416))
        v.y-=sagging*(1.481+.038*length)
        v.x+=sagging*(beta+.122*(v.x-l.x))
        v.z+=sagging*(.57*Math.cos(l.i*1.321)+.093*(v.z-l.z))
      }
    }
    curve[n+1].set(l.x,base+.047,l.z)
    const empty=L-l.ds*n
    const limit=n*sub+Math.max(1,Math.ceil(sub*empty/l.ds))
    for(let k=0;k<=limit;k++){
      const j=Math.min(Math.floor(k/sub),n)
      const f=j<n?k/sub-j:clamp((k-n*sub)/(limit-n*sub))
      const s=next[k]=Math.min(L,j*l.ds+f*(j<n?l.ds:empty))
      const A=curve[Math.max(0,j-1)],B=curve[j],C=curve[j+1],D=curve[Math.min(n+1,j+2)]
      const v=centers[k]
      v.copy(B).lerp(C,f)
      if(j<n){
        const q=.443*f*(1-f)
        v.addScaledVector(temp.copy(B).multiplyScalar(2).sub(A).sub(C),q*(1.-f))
        v.addScaledVector(temp.copy(C).multiplyScalar(2).sub(B).sub(D),q*f)
      }
      const swell=smooth(l.r*.13,l.r*1.41,L-s)
      const stretch=clamp(l.ds/Math.max(.033,B.distanceTo(C)),.911,1.134)
      thickness[k]=l.hole-.016+swell*(l.r*Math.sqrt(stretch)-l.hole+.016)
    }
    across.set(1,0,0);last.set(0,1,0)
    for(let k=limit;k>=0;k--){
      dir.subVectors(centers[Math.min(limit,k+1)],centers[Math.max(0,k-1)])
      if(dir.lengthSq()<1.e-6)dir.copy(last)
      else dir.normalize()
      q.setFromUnitVectors(last,dir)
      across.applyQuaternion(q).normalize()
      cross.crossVectors(across,dir).normalize()
      last.copy(dir)
      const radius=thickness[k]*Math.sqrt(smooth(-.033*l.r,.86*l.r,L))
      const span=(next[Math.min(limit,k+1)]-next[Math.max(k-1,0)])*.5
      field.add(l,centers[k],radius,next[k],span)
      if(k===limit){
        band(l,centers[k],dir,across,cross,0,next[k],0,1,0,false)
        band(l,centers[k],dir,across,cross,radius,next[k],0,1,0,true)
      }
      band(l,centers[k],dir,across,cross,radius,next[k],0,0,1,k<limit)
      if(!k){
        for(let j=1;j<=cap;j++){
          const a=PI*.5*j/cap,cs=Math.cos(a),sn=Math.sin(a)
          smoothCenter.copy(centers[0]).addScaledVector(dir,-sn*radius*.956)
          band(l,smoothCenter,dir,across,cross,radius*cs,0,sn,-sn,cs,true)
        }
      }
    }
    shape(start)
  }
  function changed(a,n){
    a.clearUpdateRanges();a.addUpdateRange(0,n);a.needsUpdate=true
  }
  return {draw(s){
    const flow=s.live?.flow,age=flow?.age||0,sag=s.live?.sag||0
    const shift=age<2.18&&flow?age+1:sag
    if(s.i===previous&&previousResponse===shift)return
    previousResponse=shift
    previous=s.i;used=0;count=0
    const i=Math.min(tables.length.shape[0]-1,s.i),a=Math.floor(i),b=Math.min(tables.length.shape[0]-1,a+1)
    for(const l of meta.ports){
      const start=length[sheets*a+l.i],end=length[sheets*b+l.i]
      const L=l.exitLength=start+(end-start)*(i-a)
      if(L>.021)fit(l,i,L,age,flow?.strength||0,sag)
    }
    field.update()
    o.visible=count>0
    if(count>0){
      for(const a of buffers)changed(a,used)
      changed(index,count);geometry.setDrawRange(0,count)
    }
  },dispose(){tex.dispose();medium.dispose()}}
}
