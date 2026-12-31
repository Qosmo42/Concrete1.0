// Cold stock below the ring of upset material. Each bore displaces metal
// into a lip, a pilot cavity and the nearest free faces of the billet.
// Use normalized volume influence fields on the vertical faces. Keep the
// lower bearing plane and the edge of the top machining pass continuous.
import {T,geometry,mesh,clamp,smooth} from '../../../src/core.js'
import {finish} from './matter.js'
import {dynamicSurface} from './deform.js'

export function extrusion(piece,d,stage,color,mark){
  const w=d.cell*d.nx*.5,h=d.Y,b=d.cell
  const profile=[[.04,0],[.115,.006],[.23,.062],[.613,.412],[.687,.51],[.71,.625]]
  for(let j=0;j<=58;j++)profile.push([.71,.729+(h-1.697)*(j/58)])
  profile.push([.709,h-.859],[.68,h-.758],[.599,h-.653],[.117,h-.169],[.064,h-.11],[.01,h-.021],[0,h])
  const p=[],uv=[],parallel=[],turns=[],rings=profile.length
  const around=(r,y)=>{
    const c=Math.max(0,.384*Math.min(1.,(r+.038)/.586)),a=w+r-c,g=b+r-c
    const corners=[[a,g],[-a,g],[-a,-g],[a,-g]]
    const contour=[]
    for(let j=0;j<4;j++){
      // Clockwise from the front. Both sides of the rounded corner
      // share their vertex with the straight section.
      const [x,z]=corners[(4-j)%4], [u,v]=corners[(3-j+4)%4]
      const aa=Math.PI*(.5-.5*j)
      for(let l=0;l<6;l++){
        const a=aa-l*Math.PI/12
        const nx=Math.cos(a),nz=Math.sin(a)
        contour.push([x+c*nx,y,z+c*nz,nx,nz])
      }
      const nx=Math.cos(aa-Math.PI/2),nz=Math.sin(aa-Math.PI/2)
      const n=j%2?142:106
      for(let l=0;l<n;l++){
        const f=l/n
        contour.push([x+(u-x)*f+c*nx,y,z+(v-z)*f+c*nz,nx,nz])
      }
    }
    return contour
  }
  let count
  for(let j=0;j<rings;j++){
    const [r,y]=profile[j]
    const ring=around(r,y)
    count=ring.length
    for(let i=0;i<count;i++){
      const [x,yy,z,nx,nz]=ring[i],k=p.length/3
      p.push(x,yy,z)
      parallel.push(nx,nz)
      uv.push(nz>.82&&z>b-.3?clamp(.5+x/(2*w+1.42)):0,clamp(y/h))
      if(j<rings-1){
        const next=i+1<count?k+1:k-count+1
        turns.push(k,next,k+count,k+count,next,next+count)
      }
    }
  }
  const g=geometry(p,turns,uv)
  const pos=g.attributes.position.array
  const K=pos.length/3
  const flow=new T.BufferAttribute(new Float32Array(K),1)
  g.setAttribute('deformation',flow)
  g.setAttribute('stock',new T.BufferAttribute(pos.slice(),3))
  const finishSide=finish(stage,'rolled-sides-1',{
    color,metal:.951,rough:.337,options:{map:mark},
    attributes:'attribute float deformation; attribute vec3 stock;',
    varyings:'varying vec3 billetP; varying float barrel;',
    vertex:'billetP=stock;barrel=deformation;',
    paint:`
      vec3 p=billetP;
      vec4 skin=grit(p*8.7);
      float wax=turbulence(p*.105);
      float old=grit(p*vec3(6.897,.10,5.656)).g;
      float tooth=grit(p*vec3(12.776,.092,13.796)).z;
      float scores=smoothstep(.747,.923,grit(p*vec3(.35,7.13,.494)).a+.117*skin.x);
      float work=smoothstep(.05,1.32,barrel);
      float grain=grit(vec3(p.x*.92,p.y*3.47,p.z*1.26)).x;
      float lump=turbulence(p*.57);
      float pits=smoothstep(.845,.971,skin.x+.113*lump);
      float swipe=smoothstep(.53,.811,wax+.19*grain);
      float line=pow(abs(cos(.063*p.x+.25*p.z+2.6*wax+.21*p.y)),22.)*smoothstep(.61,.944,.39*old+.86*grain);
      float drawn=grit(p*vec3(1.74,6.553,1.164)+vec3(grain)).y;
      float fold=work*pow(.5+.5*cos(6.213*p.y+.213*(p.z+p.x)+5.11*lump+1.93*drawn),5.);
      float h=.00146*skin.x+.00357*old+.0077*tooth-.0041*scores-.0061*line+
              work*(.031*lump+.0037*drawn+.0047*fold)-.008*pits;
      float smudge=clamp(1.06+.08*(lump-.522)+.12*(old-.58)-.113*swipe,.48,1.2);
      diffuseColor.rgb*=smudge*(1.-.273*pits-.132*scores-.083*line);
      surfaceRough+=.091*(old-.52)+.151*(wax-.57)+.049*swipe-.079*work+.047*fold+.139*pits;
      metalAmount-=.21*pits+.027*line;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,h);'
  })
  const update=dynamicSurface(g,112)
  mesh(piece,g,finishSide)
  // Bottom rectangle and chamfer contact patch.
  const indices=[]
  for(let i=1;i<count-1;i++)indices.push(0,i+1,i)
  const lower=geometry(p.slice(0,count*3),indices,uv.slice(0,count*2))
  lower.setAttribute('stock',new T.BufferAttribute(lower.attributes.position.array.slice(),3))
  lower.setAttribute('deformation',new T.BufferAttribute(new Float32Array(count),1))
  mesh(piece,lower,finishSide)
  const area=new Float32Array(K)
  for(let j=1;j<rings-1;j++)for(let i=0;i<count;i++){
    const k=j*count+i,l=k+(i>0?-1:count-1),m=k+(i+1<count?1:1-count)
    area[k]=.25*(profile[j+1][1]-profile[j-1][1])*Math.hypot(p[l*3]-p[m*3],p[l*3+2]-p[m*3+2])
  }
  // The discrete integral of normal displacement over the free sides is
  // the assigned volume. The small corner term is second order in the
  // thickness of the extrusion. Shoulder flow remains after unloading.
  const curve=d.layout.map(({x,z,bite})=>{
    let volume=0
    const wt=new Float32Array(K)
    for(let k=0;k<K;k++){
      const dist2=(p[k*3]-x)**2+(p[k*3+2]-z)**2
      const y=p[k*3+1],q=h-y
      const source=Math.exp(-dist2/(408.7*bite))
      const stretch=Math.exp(-((q/(h*.469))**1.743))*smooth(.55,6.72,q)*smooth(0.,3.16,y)
      const scale=1.+.068*Math.sin(23.46*bite+.55*q+.241*x+.137*z)+.026*Math.sin(.482*q+x+z)
      wt[k]=source*scale*stretch
      volume+=wt[k]*area[k]
    }
    for(let k=0;k<K;k++)wt[k]/=volume
    return wt
  })
  const drive=new Float64Array(curve.length)
  let last=-1
  function feed(i,volume){drive[i]=volume}
  function apply(){
    const total=drive.reduce((s,x)=>s+x,0.)
    if(Math.abs(total-last)<.0003)return
    last=total
    for(let k=0;k<K;k++){
      let e=0.
      for(let j=0;j<drive.length;j++)e+=drive[j]*curve[j][k]
      pos[k*3]=p[k*3]+parallel[k*2]*e
      pos[k*3+2]=p[k*3+2]+parallel[k*2+1]*e
      flow.array[k]=e
    }
    flow.needsUpdate=true
    update()
  }
  return {feed,apply}
}
