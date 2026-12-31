import {T,PI,TAU,group,mesh,torus,lathe,pathTube,combine,geometry,smooth,drawMap} from '../../../src/core.js'
import {finish} from './matter.js'

// All dimensions are in mm in the moving end frame. The opening has a
// short, almost rectilinear front and a wider lobe at the drinking edge.
function aperture(){
  const path=new T.Shape()
  path.moveTo(0,3.77)
  path.bezierCurveTo(4.31,3.77,9.35,7.77,9.35,12.91)
  path.bezierCurveTo(9.35,18.09,4.43,19.13,0,19.13)
  path.bezierCurveTo(-4.43,19.13,-9.35,18.09,-9.35,12.91)
  path.bezierCurveTo(-9.35,7.77,-4.31,3.77,0,3.77)
  return path
}

function trace(part,scale=.96,y=.04,n=146){
  return part.getSpacedPoints(n).slice(0,-1).map(p=>[p.x*scale,y,p.y*scale])
}
function stamp(root,path,mat,y,h,r){
  const solid=new T.ExtrudeGeometry(path,{depth:h,bevelThickness:r,bevelSize:r,bevelSegments:6,curveSegments:30})
  const obj=mesh(root,solid,mat,0,y,0)
  obj.rotation.x=Math.PI*.5
  return obj
}

// Faint raised marks left by the tooling rather than a printed decal.
function dieCode(seed){
  const tag=drawMap(1024,1024,c=>{
    c.fillStyle='#000';c.fillRect(0,0,1024,1024)
    c.fillStyle=c.strokeStyle='#fff'
    c.scale(1024/46,1024/46)
    c.translate(23,23)
    c.save();c.translate(-15.08,-1.31);c.rotate(-.023)
    c.font='bold 2.39px Helvetica';c.textAlign='center'
    c.fillText(seed===37?'6B':seed===52?'8A':'3D',0,.72)
    c.restore();c.save();c.translate(15.426,-.837);c.rotate(.085)
    c.lineJoin='round';c.lineCap='round';c.lineWidth=.243
    for(let i=0;i<3;i++){
      c.beginPath();c.moveTo(-.295,-1.44);c.lineTo(.31,-1.44)
      c.quadraticCurveTo(.75,-1.4,1.31,-.162)
      c.lineTo(1.35,-.71);c.moveTo(1.31,-.162);c.lineTo(.819,-.341);c.stroke()
      c.rotate(2*PI/3)
    }
    c.restore()
  },false,false)
  return tag
}

function metal(stage,part,tag){
  const panel=part===0,clip=part===1,bright=part===2,flap=part===3
  const m=finish(stage,'drink-alloy-1-'+part,{
    color:flap?0xa19b90:clip?0xeaf3fb:0xe0e4e6,
    metal:bright?.973:flap?.82:clip?.821:.91,
    rough:bright?.178:clip?.313:flap?.46:.253,
    options:{clearcoat:bright?.041:.081,clearcoatRoughness:.251,side:T.DoubleSide},
    uniforms:{brushed:{value:stage.maps.milledP},...(panel?{code:{value:tag}}:{})},
    varyings:'varying vec3 stock;\n',
    vertex:'stock=position;',
    library:'uniform sampler2D brushed;\n'+(panel?'uniform sampler2D code;\n':''),
    paint:`
      vec2 p=stock.xz;
      float radius=length(p);
      vec3 st=vec3(p.x,p.y,stock.y);
      vec2 rolled=mat2(.994,.109,-.109,.994)*p;
      float scar=texture2D(brushed,p*.0158+vec2(.134,.436)).r-.47;
      float along=grit(vec3(rolled.x*1.15,rolled.y*24.,1.17)).z-.5;
      float groove=grit(vec3(rolled.x*.41,rolled.y*4.3,.537)).w-.5;
      float spindle=grit(vec3(p*.19,radius*19.)).x-.5;
      float satin=grit(st*23.9).g-.5;
      float spot=matter(st*1.32).x-.5;
      float bloom=turbulence(st*.361)-.5;
      float burnish=groove*.83+along*.67+spindle*.51;
      float wear=smoothstep(.098,.43,abs(scar));
      float printing=${panel?'texture2D(code,p*vec2(1.,-1.)/46.+.5,.48).x':'.0'};
      float dust=spot*.078+bloom*.122;
      float oxide=1.+dust+.122*burnish-.043*wear+.13*satin;
      surfaceRough+=.077*burnish+.063*spot+.056*wear+.024*bloom+.034*printing;
      float h=.0021*groove+.0033*along+.0021*spindle+.0043*bloom+.0008*satin-.0053*wear+.036*printing;
      float coverage=1.;
      ${panel?`
        // Diffuse contact beneath the tab with its real through hole,
        // a shadow from the folded edge and the little centre rivet.
        vec2 q=mat2(.998,-.061,.061,.998)*p+vec2(.171,-.137);
        float f=clamp((q.y+13.)*.062,.0,1.);
        float d=length(vec2(q.x,q.y-clamp(q.y,-9.1,1.11)));
        float ao=(1.-smoothstep(5.88,7.31+1.83*(1.-f),d))*(.41+.32*f);
        float cut=length((q+vec2(.0,9.36))*vec2(1.,1.1));
        float loop=1.-smoothstep(1.6,4.58,cut);
        float rim=smoothstep(18.63,22.43,radius);
        float hub=1.-smoothstep(1.51,2.466,length(p-vec2(.0,.563)));
        coverage=(1.-ao*(1.-loop*.819))*(1.-rim*.621)*(1.-hub*.61);
        coverage*=1.-.39*printing;
      `:`coverage=${flap?'.164':'1.'};`}
      diffuseColor.rgb*=oxide*vec3(.986,.997,1.023);
    `,
    normals:`normal=perturbHeight(vViewPosition,normal,h);`,
    post:`outgoingLight*=coverage;`
  })
  // Give the private stamp texture the same lifetime as this piece.
  if(panel)m.stampTexture=tag
  return m
}

const ridge=(u,w)=>Math.exp(-u*u/(w*w))
function panelShape(){
  const n=248,m=134
  const rim=aperture().getSpacedPoints(n)
  const pos=[],idx=[],slot=[]
  const C=11.47
  // Radial ruling from the opening to the inner wall leaves a continuous
  // cut surface at every pitch, including the rolled-down edge.
  for(let i=0;i<n;i++){
    const p=rim[i],ri=Math.hypot(p.x,p.y-C)
    const a=p.x/ri,b=(p.y-C)/ri
    const ro=Math.sqrt(22.423**2-C*C*a*a)-C*b
    for(let j=0;j<=m;j++){
      const d=(ro-ri)*j/m
      const x=a*(ri+d),z=C+b*(ri+d),r=Math.hypot(x,z)
      const k=pos.length/3
      const slotX=Math.abs(x)-8.271+.041*(z+7.)+.0223*(z+6.)**2
      const lobes=smooth(-14.87,-11.64,z)*(1-smooth(-2.54,-.16,z))
      const waist=Math.hypot(x*.876,z*.852)
      const hub=Math.hypot(x,z-.62)
      const loop=Math.hypot(x*.76,z+10.443)
      const boundary=1.-smooth(19.9,22.14,r)
      const central=-.067*ridge(waist,14.77)+.049*Math.sin(.272*x+.221*z)
      const raised=.183*ridge(hub,3.219)-.044*ridge(hub-2.643,.435)
      const reinforcement=lobes*(.197*ridge(slotX,.694)-.056*ridge(Math.abs(slotX)-.939,.393))
      const thumb=-.182*ridge(loop,4.825)+.094*ridge(loop-5.187,.561)*smooth(9.,12.7,-z)
      const rings=.108*ridge(r-20.09,.421)-.103*ridge(r-20.776,.27)+.047*ridge(r-21.449,.159)
      const opening=.164*ridge(d-.61,.43)-.112*ridge(d-1.108,.184)+.054*ridge(d-1.421,.238)
      const y=-1.466+boundary*(central+raised+reinforcement+thumb+opening)+rings-.042*ridge(d,.121)
      pos.push(x,y,z)
      if(j===0)slot.push([x,y,z])
      if(j>0){
        const v=(i===n-1?j:k+m+1)
        idx.push(k-1,v-1,v,k-1,v,k)
      }
    }
  }
  const count=pos.length/3
  for(let j=0;j<count;j++)pos.push(pos[j*3],pos[j*3+1]-.248,pos[j*3+2])
  for(let i=0,len=idx.length;i<len;i+=3)idx.push(idx[i]+count,idx[i+2]+count,idx[i+1]+count)
  for(let i=0;i<n;i++){
    const a=i*(m+1),b=((i+1)%n)*(m+1)
    idx.push(a,a+count,b+count,a,b+count,b)
  }
  return {panel:geometry(pos,idx),slot}
}

function ring(root,clip,edge){
  const finger=new T.Shape()
  finger.moveTo(-4.271,5.343)
  finger.bezierCurveTo(-2.11,5.74,2.33,5.74,4.271,5.343)
  finger.bezierCurveTo(6.344,5.01,6.86,3.33,6.286,.917)
  finger.bezierCurveTo(5.824,-2.19,6.264,-5.72,6.467,-8.9)
  finger.bezierCurveTo(6.82,-17.55,-6.82,-17.55,-6.467,-8.9)
  finger.bezierCurveTo(-6.264,-5.72,-5.824,-2.19,-6.286,.917)
  finger.bezierCurveTo(-6.86,3.33,-6.344,5.01,-4.271,5.343)
  const loop=new T.Path()
  loop.absellipse(0,-9.296,4.581,3.986,0,TAU,true)
  finger.holes.push(loop)
  const bridge=new T.Path()
  bridge.moveTo(-4.746,-1.827)
  bridge.bezierCurveTo(-4.434,-5.453,4.434,-5.453,4.746,-1.827)
  bridge.lineTo(4.431,1.78);bridge.lineTo(3.287,1.768)
  bridge.bezierCurveTo(3.32,-3.57,-3.32,-3.57,-3.287,1.768)
  bridge.lineTo(-4.431,1.78);bridge.closePath();finger.holes.push(bridge)
  const tab=group(root,0,-.811,0)
  tab.rotation.y=-.052
  stamp(tab,finger,clip,-.083,.247,.198)
  // Drawn edges roll under the fingernail. A tight inner radius and a
  // second lip underneath catch the highlights as the view moves.
  pathTube(tab,trace(finger,.988,.013),.344,clip,216,16,true)
  pathTube(tab,trace(finger,.932,-.038),.118,edge,216,10,true)
  const hem=torus(tab,4.789,.316,clip,.016,0,-9.296,124,18)
  hem.scale.y=.877
  const shine=torus(tab,4.918,.094,edge,.231,0,-9.296,110,12)
  shine.scale.y=.88
  const seam=torus(tab,4.747,.111,edge,-.219,0,-9.296,110,12)
  seam.scale.y=.869
  const slot=trace(bridge,1.,.036,128)
  pathTube(tab,slot,.174,edge,148,12,true)
  for(const side of [-1,1]){
    const fin=(q,y,z)=>[side*q,y,z]
    pathTube(tab,[fin(4.79,.003,3.94),fin(5.613,.099,2.63),fin(5.451,.141,-.93),fin(5.411,.106,-4.61),fin(5.11,.061,-7.36)],.251,clip,84,12)
    pathTube(tab,[fin(2.362,-.036,2.41),fin(2.035,.067,3.17),fin(.513,.018,3.82)],.115,edge,48,10)
  }
  combine(tab)
  return tab
}

// A double seam encloses a little air. As the tilted can touches the tangent
// fillet of the die, the seam locally yields before the shoulders buckle.
// Work in the cap frame, project against the circular tool with a short
// smooth contact ramp and update its normal by the same derivative.
function doubleSeam(root,seam,axisX,radius){
  seam.userData.independent=true
  seam.updateMatrix()
  seam.geometry.applyMatrix4(seam.matrix)
  seam.rotation.set(0,0,0)
  seam.position.set(0,0,0)
  const {position:p,normal:n}=seam.geometry.attributes
  const home=p.array.slice(),rest=n.array.slice()
  p.setUsage(T.DynamicDrawUsage)
  n.setUsage(T.DynamicDrawUsage)
  const up=new T.Vector3(),back=new T.Quaternion(),m=new T.Matrix4()
  return gap=>{
    up.set(0,1,0).applyQuaternion(back.copy(root.quaternion).invert())
    const a=m.makeRotationFromQuaternion(root.quaternion).elements
    const dx=root.position.x-axisX,dz=root.position.z,room=gap-root.position.y
    const px=up.x,py=up.y,pz=up.z
    const w=.023
    p.array.set(home);n.array.set(rest)
    for(let k=0;k<home.length;k+=3){
      const x=home[k],y=home[k+1],z=home[k+2]
      let hit=x*px+y*py+z*pz-room
      if(hit<=-w-.026)continue
      const wx=a[0]*x+a[4]*y+a[8]*z+dx,wz=a[2]*x+a[6]*y+a[10]*z+dz
      const d=Math.sqrt(wx*wx+wz*wz)
      if(d>=radius)continue
      // A chord on the 272-sided double seam can span the tangent line
      // before either endpoint touches. Allow for its sagitta at the lip.
      hit+=.026*smooth(radius-2.18,radius-1.49,d)
      const r=Math.max(0,d-radius+1.24),h=Math.sqrt(1.24*1.24-r*r)
      const c=hit-1.24+h
      if(c<=-w)continue
      const f=Math.min(1,(c+w)*.5/w)
      const u=c<w?f*f*w:c
      p.array[k]-=px*u;p.array[k+1]-=py*u;p.array[k+2]-=pz*u
      const b=-r/(1.24*Math.max(1.e-5,d))
      const nx=rest[k]*(1-f)+f*(px*h/1.24+b*(wx*a[0]+wz*a[2]))
      const ny=rest[k+1]*(1-f)+f*(py*h/1.24+b*(wx*a[4]+wz*a[6]))
      const nz=rest[k+2]*(1-f)+f*(pz*h/1.24+b*(wx*a[8]+wz*a[10]))
      const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz)
      n.array[k]=nx*inv;n.array[k+1]=ny*inv;n.array[k+2]=nz*inv
    }
    p.needsUpdate=n.needsUpdate=true
  }
}
export function rolledEnd(root,stage,seed,axisX=0,radius=35.1){
  const sheet=metal(stage,0,dieCode(seed)),clip=metal(stage,1),edge=metal(stage,2),inner=metal(stage,3)
  const {panel,slot}=panelShape()
  mesh(root,panel,sheet)
  pathTube(root,slot,.071,edge,248,12,true)
  const shoulder=lathe(root,[[25.963,.441],[25.677,.126],[24.81,-1.898],[24.514,-2.57],[24.314,-2.774],
    [24.102,-2.844],[23.892,-2.836],[23.676,-2.711],[23.454,-2.424],[23.196,-1.941],[22.924,-1.768],
    [22.765,-1.719],[22.284,-1.708],[22.296,-1.458],[22.817,-1.458],[23.062,-1.533],[23.316,-1.741],
    [23.727,-2.368],[23.924,-2.528],[24.105,-2.527],[24.251,-2.441],[24.365,-2.248],[25.487,.281],[25.811,.624]],edge,0,0,0,224)
  const rolls=[torus(root,26.322,.823,edge,0,0,0,272,36),shoulder,
    torus(root,25.628,.106,clip,.279,0,0,224,12)].map(m=>doubleSeam(root,m,axisX,radius))
  torus(root,24.04,.155,inner,-2.537,0,0,224,14)
  torus(root,21.526,.104,edge,-1.426,0,0,224,12)
  // Fold the scored tongue below the plane, preserving the hinge.
  const flap=group(root,0,-1.752,3.862)
  flap.rotation.x=1.231
  const tongue=stamp(flap,aperture(),inner,.009,.212,.047)
  tongue.userData.independent=true
  tongue.position.z=-3.768;tongue.scale.setScalar(.955)
  lathe(root,[[0,-1.408],[2.082,-1.413],[2.009,-1.277],[1.725,-1.066],[1.672,-.719],
    [1.792,-.692],[1.845,-.62],[1.811,-.514],[1.723,-.451],[1.513,-.413],[1.179,-.402],[1.016,-.426],
    [.891,-.472],[.766,-.501],[0,-.513]],edge,0,0,.618,88)
  torus(root,1.806,.077,clip,-.659,0,.618,90,14)
  torus(root,1.177,.056,clip,-.446,0,.618,76,12)
  // Leave the plate separately indexed; batch all the drawn fittings.
  const skin=root.children.find(o=>o.geometry===panel)
  skin.userData.independent=true
  combine(root)
  const tab=ring(root,clip,edge)
  return (gap,load,angle=1.231)=>{
    flap.rotation.x=angle
    for(const contact of rolls)contact(gap)
    // The tab rests slightly proud after opening. Under contact its
    // spring gently flattens. Never turn it into a free rigid object.
    const f=smooth(0.,328.,load)
    tab.rotation.x=.056-.031*f
  }
}
