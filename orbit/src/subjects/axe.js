import {T,mesh,group,box,clamp,drawMap} from '../../../src/core.js'
import {ram,label} from './common.js'
import {finish} from './matter.js'
import {pin} from '../../../src/rig/machine.js'

function honedEdge(m){
  const p=[],st=[]
  function tri(a,b,c,slot){
    p.push(...a,...b,...c)
    st.push(slot,slot,slot)
  }
  function ring(y,r){
    const k=m.width,l=Math.min(r*.693,.881)
    return [[-r,y,-k+l],[-r+l,y,-k],[r-l,y,-k],[r,y,-k+l],[r,y,k-l],[r-l,y,k],[-r+l,y,k],[-r,y,k-l]]
  }
  const profile=m.profile
  for(let i=1;i<profile.length;i++){
    const low=ring(...profile[i-1]),high=ring(...profile[i])
    for(let j=0;j<8;j++){
      const k=(j+1)%8
      tri(low[j],high[j],high[k],j)
      tri(low[j],high[k],low[k],j)
      if(i===1)tri([0,0,0],low[j],low[k],8)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('edge',new T.Float32BufferAttribute(st,1))
  g.computeVertexNormals()
  return g
}

export function axe(stage,m){
  const base=group(stage.rig.head)
  const mount=group(base,0,m.post,0),hardware=stage.rig.m
  ram(stage,74.81,0,16.3,mount,28)
  const depth={value:0}
  const stencil=drawMap(416,192,(c,w,h)=>{
    c.fillStyle='#000';c.fillRect(0,0,w,h)
    label(c,'CR – V',w*.5,56,54,'#fff')
    label(c,'W  '+(m.white?'04':'02'),w*.5,139,63,'#fff')
  },false,false)
  const plate=finish(stage,'worn-steel-wedge',{
    metal:.954,rough:.291,options:{clearcoat:.061,clearcoatRoughness:.42},
    attributes:'attribute float edge;',
    varyings:'varying vec3 bevelPos; varying float sideIdx;',
    uniforms:{witness:depth,stencil:{value:stencil}},
    library:'uniform float witness; uniform sampler2D stencil;',
    vertex:'bevelPos=position;sideIdx=edge;',
    paint:`
      vec3 a=bevelPos;
      float border=1.-step(.1,mod(sideIdx,2.));
      float narrow=float(sideIdx==1.||sideIdx==5.);
      float join=1.-smoothstep(47.,56.,a.y);
      float t=sideIdx==3.||sideIdx==7.?a.z:a.x;
      float h=a.y;
      vec4 grease=matter(a*.173);
      vec4 nick=grit(a*2.73);
      vec4 line=grit(vec3(t*8.31,h*.0441,3.01));
      vec4 brash=grit(vec3(t*.11,h*3.91,11.6));
      vec4 hot=matter(vec3(t*.238,h*.093,17.2));
      vec4 mark=grit(vec3(t*3.39,h*.13,31.1));
      vec2 xy=vec2(t*.047,.047*(h-71.)*2.164)+.5;
      float letters=texture2D(stencil,xy).r*narrow;
      float scuff=.314*line.r+.243*brash.g+.253*grease.b+.19*nick.a;
      float wear=smoothstep(.618,.82,.535*line.r+.312*mark.y+.184*nick.z);
      float lip=1.-smoothstep(4.,5.12,h+nick.x*.532);
      float coat=1.-smoothstep(48.,57.,h-1.62*grease.b+.774*hot.z);
      float grain=smoothstep(.693,.818,.688*hot.x+.138*grease.y+.177*nick.b);
      vec3 scale=mix(vec3(.063,.082,.096),vec3(.227,.168,.109),.17+.47*grain);
      scale*=.683+.447*scuff;
      vec3 edgeCol=mix(vec3(.226,.254,.279),vec3(.559,.537,.477),grease.y);
      edgeCol*=.456+.797*scuff+.287*line.g;
      vec3 steel=mix(scale,edgeCol,.06+.89*coat);
      steel=mix(steel,vec3(.814,.74,.601),clamp(.253*border+.371*lip+.423*wear+.162*letters,0.,1.));
      float varnish=smoothstep(.496,.793,.373*line.g+.31*hot.y+.144*grease.z+.214*brash.z);
      varnish*=(1.-smoothstep(witness-1.,witness+1.,h))*(1.-narrow);
      diffuseColor.rgb=mix(steel,vec3(.439,.227,.046),.343*varnish);
      metalAmount=.929-.279*varnish-.171*letters;
      surfaceRough=.397+.146*scuff-.136*coat-.097*lip-.092*border-.119*wear+.193*letters;
      float height=.013*nick.r+.011*brash.r-.018*wear-.041*letters+.037*varnish;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,height);'
  })
  const blade=honedEdge(m)
  for(let j=0;j<(m.white?2:1);j++){
    const part=group(base,0,j*.00046,0)
    part.rotation.y=j*Math.PI*.5
    mesh(part,blade,plate)
    box(part,2*m.halfWidth+7.4,8.,m.width*2+2.214,hardware.black,0,m.post-3.6,0,1.013)
    box(part,2*m.halfWidth+1.72,1.764,m.width*2+1.032,hardware.zinc,0,m.post-7.66,0,.374)
    for(const end of [-1,1])for(const x of [-1,1]){
      const g=group(part,0,m.post-3.81,end*(m.width+1.113))
      if(end<0)g.rotation.y=Math.PI
      pin(g,hardware,2.83,x*11.17,0,0,'z')
    }
  }
  return {set(f){depth.value=m.bladeTravel*f.depth},dispose(){stencil.dispose()}}
}
