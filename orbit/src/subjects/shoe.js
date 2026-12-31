import {T,clamp,lerp,TAU} from '../../../src/core.js'
import {finish} from './matter.js'

// A face-milled block. Fillets are evaluated in material space first,
// followed by the actual height of the die and its inverse transpose.
export function waveShoe(meta,size){
  const [width,thick,depth]=size
  const radius=.79
  const pts=[],norm=[],uv=[],idx=[],div=[132,2,meta.second?90:3]
  const a=TAU/46
  for(let face=0;face<3;face++)for(const side of [-1,1]){
    const s=(face+1)%3,t=(face+2)%3
    const x=div[s],z=div[t],first=pts.length/3
    const v=new T.Vector3(),n=new T.Vector3()
    for(let j=-3;j<=z+3;j++)for(let i=-3;i<=x+3;i++){
      const st=[0,0,0]
      st[face]=side*(size[face]/2)
      const coord=(k,l,m)=>lerp(radius-size[k]*.5,size[k]*.5-radius,clamp(l/m))+radius*(l-clamp(l,0,m))/3
      st[s]=coord(s,i,x);st[t]=coord(t,j,z)
      const foot=st.map((p,k)=>clamp(p,radius-size[k]/2,size[k]/2-radius))
      v.fromArray(foot)
      n.fromArray(st).sub(v).normalize()
      v.addScaledVector(n,radius)
      const h=meta.crest*((1.-Math.cos(v.x*a))+meta.second*(1.-Math.cos(v.z*a)))
      const u=.5+v.y/thick
      const ny=n.y/(1.-h/thick)
      const jac=(1.-u)*meta.crest*a*ny
      n.set(n.x-jac*Math.sin(v.x*a),ny,n.z-jac*meta.second*Math.sin(v.z*a)).normalize()
      norm.push(n.x,n.y,n.z)
      pts.push(v.x,lerp(h,thick,u),v.z)
      uv.push((v.x+v.z)*.00394,u*.29)
      if(i>-3&&j>-3){
        const k=pts.length/3-1
        if(side>0)idx.push(k-x-8,k-x-7,k,k-x-8,k,k-1)
        else idx.push(k-x-8,k,k-x-7,k-x-8,k-1,k)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  return g
}

export function groundSteel(stage){
  const steel=finish(stage,'shoe/mill',{
    color:0xd4d6d6,metal:.967,rough:.304,
    uniforms:{patina:{value:stage.maps.milledP}},
    varyings:'varying vec3 cutP,cutSurface;',
    vertex:'cutP=position;cutSurface=normal;',
    library:'uniform sampler2D patina;',
    paint:`
      vec3 p=cutP;
      vec2 uv=vec2((p.x-p.z)*.00936,p.y*.03533);
      vec4 rough=texture(patina,uv*.384+vec2(.145,.492));
      float wear=texture(patina,uv*vec2(.846,.298)+vec2(.713,.125)).x;
      float lines=grit(p*vec3(.0367,6.6,.057)).y;
      float finish=grit(p*vec3(.173,11.31,.189)).r;
      float edge=1.-smoothstep(.071,.95,abs(cutSurface.y));
      float oil=matter(p*.071).a-.5;
      float score=(.641*lines+.52*finish-.58)*edge;
      float cloud=rough.x+wear-.8;
      float q=.063*oil+.089*cloud;
      diffuseColor.rgb*=vec3(.932,.945,.968)+q+.197*score;
      diffuseColor.rgb+=vec3(.049,.029,.01)*max(0.,oil-.12)*2.;
      surfaceRough=.32+.092*cloud+.046*oil+.112*score;
      float toolGroove=.0047*score+.0092*wear;
    `,
    normals:`
      normal=perturbHeight(vViewPosition,normal,toolGroove);
      nonPerturbedNormal=normal;
    `
  })
  const prev=steel.onBeforeCompile
  steel.onBeforeCompile=(s,r)=>{
    prev(s,r)
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=.3125;')
  }
  return steel
}
