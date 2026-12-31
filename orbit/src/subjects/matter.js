import {T,random,physical} from '../../../src/core.js'

// Shared trilinear volume. Sampling this field in the original material
// coordinates gives coherent grain through a fracture, without UV seams.
const volumes=new WeakMap()
export function volume(stage){
  if(volumes.has(stage))return volumes.get(stage)
  const k=72,n=k**3*4,rng=random(89335)
  const data=new Uint8Array(n)
  for(let i=0;i<n;i++)data[i]=rng(0,256)
  const tex=new T.Data3DTexture(data,k,k,k)
  tex.format=T.RGBAFormat
  tex.type=T.UnsignedByteType
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  volumes.set(stage,tex)
  return tex
}
export const grainGLSL=`
  uniform highp sampler3D mottled;
  // One texture cell is one unit of the requested material-space field.
  vec4 matter(vec3 p){
    vec3 c=floor(p);
    vec3 a=fract(p);
    vec3 t=a*a*(3.-2.*a);
    return texture(mottled,(c+t+.5)/72.);
  }
  vec4 grit(vec3 p){return texture(mottled,(p+.5)/72.);}
  float turbulence(vec3 p){
    return .528*matter(p).x+.278*matter(p*2.12).y+.131*matter(p*4.29).z+.063*matter(p*8.83).w;
  }
  // Robust derivative frame for geometric roughness and relief. Inputs in mm.
  vec3 perturbHeight(vec3 view,vec3 N,float height){
    vec3 dx=dFdx(view),dy=dFdy(view);
    vec3 r1=cross(dy,N),r2=cross(N,dx);
    float det=dot(dx,r1);
    vec3 grad=sign(det)*(dFdx(height)*r1+dFdy(height)*r2);
    return normalize((abs(det)+1.e-10)*N-grad);
  }
`
// Keep the standard lighting, area-light response, shadows, exposure and
// occlusion for each finish. Varying declarations are shared by both stages.
export function finish(stage,key,{metal=0,rough=.53,options={},uniforms={},attributes='',varyings='',vertex='',library='',paint='',normals='',post='',begin='',color=0xffffff}={}){
  const m=physical(color,metal,rough,options)
  const field=volume(stage)
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms,{mottled:{value:field}})
    s.vertexShader=varyings+'\n'+attributes+'\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n'+vertex+'\n')
    s.fragmentShader=varyings+'\n'+s.fragmentShader
      .replace('void main() {',grainGLSL+'\n'+library+'\nvoid main() {\n'+begin+'\n')
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float surfaceRough=roughness,metalAmount=metalness;
        `+paint+'\n')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(surfaceRough,.03,1.);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=clamp(metalAmount,0.,1.);')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+normals+'\n')
      .replace('#include <opaque_fragment>',post+'\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey=()=>key
  return m
}

// Creases between the original surface and a new cut. Internal triangles on
// the same side of the interface are suppressed. The first three components
// are distances to true edges. The fourth is the cutting surface ID.
export function interfaces(data,limit=10,channel='region'){
  const tag=data[channel],p=data.vertices,out=new Float32Array(4*p.length/3)
  const v=new T.Vector3(),u=v.clone(),z=v.clone()
  const vertex=i=>Math.round(p[i]*1e3)+','+Math.round(p[i+1]*1e3)+','+Math.round(p[i+2]*1e3)
  const mark=(k,a,region)=>{
    const w=k+(a+1)%3*3,s=k+(a+2)%3*3
    u.fromArray(p,w);v.fromArray(p,s).sub(u);z.fromArray(p,k+3*a).sub(u)
    const h=z.cross(v).length()/Math.max(.000001,v.length())
    for(let i=0;i<3;i++){
      let offset=(k/3+i)*4
      out[offset+a]=i===a?h:0;out[offset+3]=Math.min(out[offset+3],region)
    }
  }
  for(let i=0;i<out.length;i+=4)out[i]=out[i+1]=out[i+2]=out[i+3]=512
  for(let b=0;b<data.bodies.length;b+=3){
    const start=data.bodies[b+1]*3,end=start+data.bodies[b+2]*3
    const edges=new Map()
    for(let k=start;k<end;k+=9){
      const id=tag[k/3]
      const corners=[vertex(k),vertex(k+3),vertex(k+6)]
      for(let j=0;j<3;j++){
        const x=corners[(j+1)%3],y=corners[(j+2)%3]
        const name=x<y?x+'|'+y:y+'|'+x
        const other=edges.get(name)
        if(other){
          if((id>=limit)!==(other.id>=limit)){
            const region=Math.max(id,other.id)
            mark(other.k,other.j,region);mark(k,j,region)
          }
          edges.delete(name)
        }else edges.set(name,{k,j,id})
      }
    }
  }
  return out
}
