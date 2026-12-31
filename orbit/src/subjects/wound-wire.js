import {T,clamp,TAU,smooth,mesh} from '../../../src/core.js'
import {centreLine} from '../physics/winding.js'

// Sweep an orthonormal wire section, with separate saw cuts and ground
// flats. Section labels remain locked to the developed wire length.
export function wire(data,steps=48,reflect=null){
  const line=centreLine(data)
  const {n,p}=line
  const {meta:m,gaugeLength:dist}=data
  const last=n-1,sense=m.hand,width=m.wire,r=.5*width
  const g=new T.BufferGeometry()
  const cap=2*steps+1
  const count=n*steps+2*cap
  const make=(name,live)=>{
    const b=new T.BufferAttribute(new Float32Array(3*count),3)
    if(live)b.setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,b)
    return b.array
  }
  const pos=make('position',true),normal=make('normal',true),st=make('grain',false)
  const env=make('lapped',true)
  const indices=new Uint32Array((n+2)*steps*6)
  const cs=new Float64Array(steps),sn=cs.slice()
  const turn=(n-1)/m.turns
  for(let j=0;j<steps;j++){
    cs[j]=Math.cos(j*TAU/steps)
    sn[j]=Math.sin(j*TAU/steps)
  }
  let head=0
  const tri=(a,b,c)=>{
    indices[head++]=a;indices[head++]=sense>0?b:c;indices[head++]=sense>0?c:b
  }
  for(let i=0;i<n;i++){
    for(let j=0;j<steps;j++){
      const a=i*steps+j,k=a*3,b=i*steps+(j+1)%steps
      st[k]=dist[i];st[k+1]=cs[j];st[k+2]=sn[j]
      if(i<last){tri(a,a+steps,b);tri(b,a+steps,b+steps)}
    }
  }
  for(let face=0;face<2;face++){
    const c=n*steps+face*cap
    st[3*c]=dist[face*last]
    for(let j=0;j<steps;j++){
      const a=c+1+j,b=c+1+(j+1)%steps
      if(face)tri(c,b,a)
      else tri(c,a,b)
      const x=(face*last)*steps+j,y=(face*last)*steps+(j+1)%steps
      if(face){tri(x,a+steps,y);tri(y,a+steps,b+steps)}
      else{tri(a+steps,x,b+steps);tri(b+steps,x,y)}
      for(let k of [3*a,3*(a+steps)]){
        st[k]=dist[face*last];st[k+1]=cs[j];st[k+2]=sn[j]
      }
    }
  }
  if(head!==indices.length)throw Error('弹簧截面数量不符')
  g.setIndex(new T.BufferAttribute(indices,1))
  g.boundingSphere=new T.Sphere(new T.Vector3(0,m.height*.5,0),m.height+70)
  let oldH=-1,oldTime=-1,oldGap=-1,rang=false
  function update(s){
    const h=s.helix.cover
    if(oldH===h&&oldGap===s.gap&&oldTime===s.t&&!s.oscillation&&!rang)return
    rang=!!s.oscillation
    oldH=h;oldGap=s.gap;oldTime=s.t
    line.update(s)
    reflect?.update(p)
    const floor=.00022,roof=h-.00022
    const radius=r
    for(let i=0;i<n;i++){
      const t=i*3,u=i===last?t:t+3,l=i===0?0:t-3
      const x=p[t],y=p[t+1],z=p[t+2]
      let a=p[u]-p[l],b=p[u+1]-p[l+1],c=p[u+2]-p[l+2]
      const w=1./Math.sqrt(a*a+b*b+c*c)
      a*=w;b*=w;c*=w
      // Outward normal, followed by the upper part of the section.
      const inv=-sense/Math.sqrt(a*a+c*c),ex=c*inv,ez=-a*inv
      const fx=-ez*b*sense,fy=(ez*a-ex*c)*sense,fz=ex*b*sense
      // Local arrangement of adjacent courses in normal coordinates.
      let ux=0,uy=0,lx=0,ly=0,left=0,right=0
      for(let side=-1;side<=1;side+=2){
        const at=i+side*turn
        if(at<0||at>last)continue
        const j=Math.min(last-1,Math.floor(at)),k=j*3,dt=at-j
        const X=p[k]+dt*(p[k+3]-p[k])-x
        const Y=p[k+1]+dt*(p[k+4]-p[k+1])-y
        const Z=p[k+2]+dt*(p[k+5]-p[k+2])-z
        const axisX=X*ex+Z*ez,axisY=X*fx+Y*fy+Z*fz
        const len=Math.sqrt(axisX*axisX+axisY*axisY)
        const visible=smooth(0,.16,Math.min(at,last-at)/turn)
        const amount=visible*Math.min(1,width/len)
        if(side<0){lx=axisX/len;ly=axisY/len;left=amount}
        else{ux=axisX/len;uy=axisY/len;right=amount}
      }
      for(let j=0;j<steps;j++){
        const k=(i*steps+j)*3
        const C=cs[j],S=sn[j]
        const nx=C*ex+S*fx,ny=S*fy,nz=C*ez+S*fz
        const Y=y+ny*radius
        const down=Y<floor,up=Y>roof
        pos[k]=x+nx*radius;pos[k+1]=down?floor:up?roof:Y;pos[k+2]=z+nz*radius
        normal[k]=up||down?0:nx
        normal[k+1]=up?1:down?-1:ny
        normal[k+2]=up||down?0:nz
        const above=Math.max(0,ux*C+uy*S),below=Math.max(0,lx*C+ly*S)
        const sky=above*right,ground=below*left
        env[k]=sky*right+ground*left
        env[k+1]=Math.max(sky,ground)
        env[k+2]=Math.max(0,floor-Y,Y-roof)
      }
      if(i!==0&&i!==last)continue
      const face=i===0?0:1,sign=face?1:-1,start=n*steps+face*cap
      for(let j=0;j<=steps;j++){
        const k=3*(start+j),o=(i*steps+j-1)*3
        pos[k]=j?pos[o]:x;pos[k+1]=j?pos[o+1]:y;pos[k+2]=j?pos[o+2]:z
        normal[k]=a*sign;normal[k+1]=b*sign;normal[k+2]=c*sign
        env[k]=env[k+1]=0;env[k+2]=-1
        if(j){
          // End chamfer. Keep the outer edges coincident with the
          // ground flats, yet let the cut face have a separate normal.
          const h=k+steps*3
          const bevel=.148+.028*sn[j-1]-.014*cs[(j*7)%steps]
          const drop=bevel/radius
          const nx=cs[j-1]*ex+sn[j-1]*fx,ny=sn[j-1]*fy,nz=cs[j-1]*ez+sn[j-1]*fz
          for(let q=0;q<3;q++){
            const origin=q===0?x:q===1?y:z
            const u=normal[k+q]
            const head=q===0?nx:q===1?ny:nz
            const out=pos[o+q]-u*bevel
            pos[o+q]=q===1?clamp(out,floor,roof):out
            pos[h+q]=pos[k+q]=pos[k+q]+drop*(origin-pos[k+q])
            normal[h+q]=.94*u+.341*head
            normal[o+q]=.94*normal[o+q]+.341*u
          }
          env[h]=0;env[h+1]=0;env[h+2]=-.81
        }
      }
    }
    for(const name of ['position','normal','lapped'])g.attributes[name].needsUpdate=true
  }
  return {g,update}
}
export function windingMesh(root,data,material,reflect){
  const w=wire(data,64,reflect)
  const spring=mesh(root,w.g,material)
  spring.frustumCulled=false
  return w.update
}
