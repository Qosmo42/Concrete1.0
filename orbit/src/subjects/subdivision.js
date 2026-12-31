// Two passes of triangular subdivision on the *moving material*, then split the
// UV seam. Exact stencils from the offline process, including the two boundary rings.
import {T} from '../../../src/core.js'
import {between} from '../source.js'
function topology(n,m){
  const idx=new Uint32Array(6*n*(m-1))
  let j=0
  for(let y=0;y<m-1;y++)for(let x=0;x<n;x++){
    const a=y*n+x,b=y*n+(x+1)%n,c=a+n,d=b+n
    idx[j++]=a;idx[j++]=b;idx[j++]=y%2?d:c
    idx[j++]=y%2?a:b;idx[j++]=d;idx[j++]=c
  }
  return idx
}
function refine(input,n,alpha){
  const links=[],ids=new Map()
  const each=(a,b,c)=>{
    const key=a<b?a*n+b:b*n+a
    const old=ids.get(key)
    if(old!==undefined){links[(old-n)*4+3]=c;return old}
    const next=n+links.length/4
    links.push(a,b,c,-1);ids.set(key,next)
    return next
  }
  const ix=new Uint32Array(input.length*4)
  for(let i=0;i<input.length;i+=3){
    const a=input[i],b=input[i+1],c=input[i+2],ab=each(a,b,c),bc=each(b,c,a),ca=each(c,a,b)
    ix.set([a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca],i*4)
  }
  const edges=new Int32Array(links),factor=new Float32Array(n).fill(alpha/16)
  for(let k=0;k<edges.length;k+=4)if(edges[k+3]===-1)factor[edges[k]]=factor[edges[k+1]]=0
  const count=n+edges.length/4, out=new Float32Array(count*4)
  function smooth(p){
    out.set(p)
    for(let i=0,o=n*4;i<edges.length;i+=4,o+=4){
      const u=edges[i],v=edges[i+1],a=u*4,b=v*4,c=edges[i+2]*4,d=edges[i+3]*4
      const fa=factor[u],fb=factor[v]
      for(let j=0;j<4;j++){
        const x=p[a+j],y=p[b+j],diff=y-x
        out[a+j]+=diff*fa;out[b+j]-=diff*fb
        out[o+j]=(x+y)*.5+(d<0?0:(p[c+j]+p[d+j]-x-y)*alpha*.125)
      }
    }
    return out
  }
  return {ix,count,smooth,edges}
}
// At a tight tool radius a chord between two admissible nodes can cut
// across the steel. Refit the refined patch to the contact envelope before
// seam duplication and normal reconstruction. Use the recorded gap even if
// the ram is then backed away, preserving the dent made on the way down.
function seatAgainstDie(points,count,gap,tool){
  const {die,offset}=tool
  const edge=1.24,margin=tool.id==='flask'?.108:.073
  const side=die+2*margin,face=gap-2*margin,shoulder=gap+(tool.id==='flask'?21:26)
  for(let i=0;i<count*4;i+=4){
    const y=points[i+1]
    if(y<face||y>shoulder)continue
    const x=points[i]-offset,z=points[i+2],r2=x*x+z*z
    if(r2>=side*side)continue
    const r=Math.sqrt(r2),a=r-die+edge,b=gap-y+edge
    const u=Math.max(a,0),v=Math.max(b,0)
    const l=Math.sqrt(u*u+v*v)
    const d=l+Math.min(0,Math.max(a,b))-edge
    if(d>=2*margin)continue
    const step=d<=0?margin-d:(2*margin-d)**2/(4*margin)
    const radial=l>1e-6?u/l:a>b?1:0
    const down=l>1e-6?v/l:a>b?0:1
    if(radial>0){
      const s=step*radial/Math.max(1e-6,r)
      points[i]+=x*s;points[i+2]+=z*s
    }
    points[i+1]-=down*step
  }
}
export function rolledSurface(sides,rings,xyz,uvAt,light,tool=null){
  let ix=topology(sides,rings),n=sides*rings
  const a=refine(ix,n,.431),b=refine(a.ix,a.count,.82)
  const step=source=>b.smooth(a.smooth(source))
  n=b.count;ix=b.ix
  const rest=step(xyz),uv=new Float32Array(n*2)
  for(let k=0;k<n;k++){
    uv[k*2]=Math.atan2(rest[k*4],rest[k*4+2])/(2*Math.PI)+.5
    uv[k*2+1]=uvAt(rest[k*4+1])
  }
  const clones=[],at=new Map()
  for(let j=0;j<ix.length;j+=3){
    const a=uv[ix[j]*2],b=uv[ix[j+1]*2],c=uv[ix[j+2]*2]
    if(Math.max(a,b,c)-Math.min(a,b,c)>.5)for(let h=j;h<j+3;h++)if(uv[ix[h]*2]<.5){
      if(!at.has(ix[h])){at.set(ix[h],n+clones.length);clones.push(ix[h])}
      ix[h]=at.get(ix[h])
    }
  }
  const num=n+clones.length,g=new T.BufferGeometry()
  const chart=new Float32Array(2*num);chart.set(uv)
  clones.forEach((k,j)=>{chart[2*(n+j)]=uv[2*k]+1;chart[2*(n+j)+1]=uv[2*k+1]})
  g.setIndex(new T.BufferAttribute(ix,1))
  g.setAttribute('uv',new T.BufferAttribute(chart,2))
  const dynamic=(name,ch)=>{
    const attr=new T.BufferAttribute(new Float32Array(num*ch),ch).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,attr)
    return attr.array
  }
  const p=dynamic('position',3),w=dynamic('crimp',1),norm=dynamic('normal',3)
  // The shell is material-indexed. Visibility is evaluated at each of
  // the first refinement sites against the twice-refined mesh. The
  // remaining edge midpoints inherit a continuous value from both ends.
  const shade=dynamic('environment',3)
  const count=new Float32Array(a.count)
  const e=b.edges
  for(let i=0;i<e.length;i+=4){count[e[i]]++;count[e[i+1]]++}
  function lightField(atFrame){
    let l,r,f
    if(light){
      const [x,y,t]=between(light.frames,atFrame)
      l=2*a.count*x;r=2*a.count*y;f=t
    }
    for(let j=0;j<a.count;j++){
      const k=3*j
      if(light){
        const data=light.blocked
        shade[k]=(data[l]+f*(data[r]-data[l]))/255
        shade[k+1]=(data[l+1]+f*(data[r+1]-data[l+1]))/255
        l+=2;r+=2
      }
      shade[k+2]=0
    }
    for(let i=0;i<e.length;i+=4){
      const k=e[i]*3,q=e[i+1]*3
      const x=p[k]-p[q],y=p[k+1]-p[q+1],z=p[k+2]-p[q+2]
      const d=(norm[k]-norm[q])*x+(norm[k+1]-norm[q+1])*y+(norm[k+2]-norm[q+2])*z
      const curvature=d/Math.max(.0001,x*x+y*y+z*z)
      shade[k+2]+=curvature;shade[q+2]+=curvature
    }
    for(let j=0;j<a.count;j++)shade[3*j+2]/=count[j]
    for(let i=0,q=a.count*3;i<e.length;i+=4,q+=3){
      const k=e[i]*3,t=e[i+1]*3
      for(let j=0;j<3;j++)shade[q+j]=(shade[k+j]+shade[t+j])*.5
    }
    for(let i=0;i<clones.length;i++){
      const k=clones[i]*3
      for(let j=0;j<3;j++)shade[3*(n+i)+j]=shade[k+j]
    }
    g.attributes.environment.needsUpdate=true
  }
  function update(source,atFrame,gap){
    const field=step(source)
    if(tool)seatAgainstDie(field,n,gap,tool)
    for(let i=0;i<n;i++){
      p[3*i]=field[4*i];p[3*i+1]=field[4*i+1];p[3*i+2]=field[4*i+2];w[i]=field[4*i+3]
    }
    for(let j=0;j<clones.length;j++){
      const k=clones[j],to=n+j
      for(let s=0;s<3;s++)p[to*3+s]=p[k*3+s]
      w[to]=w[k]
    }
    norm.fill(0)
    for(let t=0;t<ix.length;t+=3){
      const a=ix[t]*3,b=ix[t+1]*3,c=ix[t+2]*3
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
      const i=p[c]-p[a],j=p[c+1]-p[a+1],k=p[c+2]-p[a+2]
      const l=y*k-z*j,m=z*i-x*k,r=x*j-y*i
      norm[a]+=l;norm[a+1]+=m;norm[a+2]+=r
      norm[b]+=l;norm[b+1]+=m;norm[b+2]+=r
      norm[c]+=l;norm[c+1]+=m;norm[c+2]+=r
    }
    for(let j=0;j<clones.length;j++){
      const k=clones[j],to=n+j
      for(let s=0;s<3;s++){
        const value=norm[3*k+s]+norm[3*to+s]
        norm[3*k+s]=norm[3*to+s]=value
      }
    }
    for(let k=0;k<norm.length;k+=3){
      const x=norm[k],y=norm[k+1],z=norm[k+2],q=1/(Math.sqrt(x*x+y*y+z*z)||1)
      norm[k]*=q;norm[k+1]*=q;norm[k+2]*=q
    }
    lightField(atFrame)
    for(const key of ['position','normal','crimp'])g.attributes[key].needsUpdate=true
    g.boundingSphere=null
  }
  return {g,update}
}
