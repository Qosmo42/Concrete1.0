import {T,group,mesh,cyl,torus,pbr,physical,lathe,pathTube,clamp,smooth,lerp,random,drawMap,repeatMap,TAU} from '../../../src/core.js'
import {seamRing,shellView} from './can.js'
import {macro,ram,turned,stroke,label,decorated} from './common.js'
function flaskPrint(seed){
  const rand=random(2751)
  return drawMap(4096,3072,(c,w,h)=>{
    c.scale(w/(Math.PI*71.9),h/169.8);c.translate(Math.PI*35.95,169.8)
    const night=seed!==52,green=night?'#f4da9b':'#16343c',stripe=night?'#e7884c':'#c97346'
    if(night){c.fillStyle='#126a69';c.fillRect(-125,-129,250,105.6)}
    // Compass rose, mountain chain with contours and etched capacity marks.
    c.save();c.translate(1.32,-88.47)
    c.beginPath();c.arc(0,0,16.68,0,TAU);c.clip()
    c.beginPath();c.arc(7.63,-6.61,3.7,0,TAU);c.fillStyle=stripe;c.fill()
    const peaks=[[-18,5.6],[-12,1.32],[-9.2,2],[-6.2,-1.23],[-4.1,-.8],[-.75,-8.94],[4.2,-1.1],[7.67,-3.6],[13,3.28],[18,1.5]]
    const detail=ps=>{
      let a=[]
      for(let i=1;i<ps.length;i++){
        const [x,y]=ps[i-1],[u,v]=ps[i]
        for(let n=0;n<22;n++)a.push([lerp(x,u,n/22),lerp(y,v,n/22)+rand(-.22,.22)])
      }
      return a
    }
    stroke(c,detail(peaks),green,.398)
    for(let j=0;j<20;j++){
      const line=peaks.map(([x,y],i)=>[x+Math.sin(j*.32+i)*1.42+j*.05,y*(1.-j*.033)+j*.73+.46])
      stroke(c,detail(line),green,rand(.103,.273))
    }
    c.restore()
    for(let i=0;i<2;i++){c.strokeStyle=green;c.lineWidth=i?.14:.43;c.beginPath();c.arc(1.32,-88.47,16.66+.77*i,0,TAU);c.stroke()}
    label(c,'N  O  R  T  H',1.24,-63.5,5.74,green,815)
    label(c,'T R A I L   S E R I E S    /    0 4',1.24,-57.93,1.88,green,520)
    stroke(c,[[-7.3,-53.8],[9.98,-53.8]],stripe,.43)
    label(c,'S U S   3 0 4     •     5 0 0  m L',1.24,-32.51,1.87,green,640)
    for(let i=0;i<37;i++){
      const y=-30-i*2.21,x=-53.1,len=(i%8===0?6.4:i%4===0?4.02:2.31)
      stroke(c,[[x,y],[x+len,y]],green,i%4===0?.225:.147)
      if(i%8===0)label(c,(100+i*12.5)+' mL',x+8,y,2.16,green,620,'left')
    }
    c.save();c.translate(92.,-84.);c.rotate(Math.PI*.5)
    label(c,'FIELD EQUIPMENT',0,0,2.93,green,680)
    label(c,'WASH  BY  HAND    /    DO  NOT  FREEZE',0,4.21,1.69,green,580)
    label(c,'LOT    NP–0446    SS     04',0,7.76,1.82,green,610)
    c.restore()
    for(let i=0;i<1260;i++){
      let x=rand(-112,112),y=rand(-137,-12)
      c.clearRect(x,y,rand(.038,.24),rand(.041,.11))
    }
  })
}
function helmetPrint(seed){
  const rng=random(9908)
  return drawMap(4096,1024,(c,w,h)=>{
    c.scale(w/448,h/81.4);c.translate(224,81.4)
    const c1=seed===52?'#f7a010':'#cf3726',dark='#332f26',pale='#f9f0cf'
    c.fillStyle=c1;c.fillRect(-224,-82,448,83)
    // Safety band, stencil cartouche and inspection tabs follow the original
    // meridional coordinates when the crown passes through the ring.
    for(const side of [-1,1]){
      c.fillStyle=pale;c.fillRect(side*105-10,-80,20,68)
      c.fillStyle=dark;c.fillRect(side*105-1.3,-80,2.6,68)
    }
    c.fillStyle=dark;c.fillRect(-224,-15,448,1.3)
    c.fillStyle=pale;c.fillRect(-224,-16,448,.52)
    c.save();c.translate(-4.8,-36);c.rotate(-.018)
    c.fillStyle=dark;c.beginPath();c.roundRect(-27,-13.5,54,27,3.6);c.fill()
    label(c,seed===52?'07':'19',0,0.9,30.6,pale,920)
    c.fillRect(-10.21,-12.25,.87,24.5);c.fillRect(6.69,-12.25,.87,24.5)
    label(c,'P R E S S    W O R K S',0,-18.0,4.4,dark,825)
    c.restore()
    c.save();c.translate(163.15,-27.3);c.rotate(.045)
    c.fillStyle=pale;c.fillRect(-16,-7,32,14)
    label(c,'NO.    6974–A',0,-3.73,3.35,dark,660)
    for(let i=-13;i<13;i+=.83){c.fillStyle=dark;c.fillRect(i,-.82,rng(.12,.7),5.32)}
    c.restore()
    // Worn edge dings are holes in the paint film, exposing the metal.
    for(let j=0;j<2520;j++){
      const x=rng(-224,224),y=j<1080?rng(-11,-1):rng(-79,-2.75)
      c.save();c.translate(x,y);c.rotate(rng(-1.37,1.37))
      const size=rng(.11,.41)*(j%43===0?6.42:1.)
      if(j%3===0){c.fillStyle='rgba(71,46,21,.22)';c.fillRect(0,-.11,size*1.34,size*.28)}
      c.clearRect(0,0,size,rng(.02,.115)*size+.042)
      c.restore()
    }
  })
}
const steel=`
  vec3 substrate=vec3(.682,.71,.723)*(.697+.375*groove+.239*fine);
  float coverage=ink.a*(1.-bite*.851);
  rLevel=.217+.089*groove+.102*(stain-.46)+.046*crease;
  if(!gl_FrontFacing){coverage=0.;substrate*=.295;rLevel+=.156;}
  diffuseColor.rgb=mix(substrate,ink.rgb*(.8+.39*stain),coverage);
  mLevel=mix(.97,.237,coverage);
  rLevel=mix(rLevel,.368+.086*(fine-.5)+.048*crease,coverage);
`
const enamel=`
  vec3 substrate=vec3(.581,.61,.623)*(.381+.452*groove+.336*fine);
  float coverage=ink.a*(1.-bite);
  vec3 paint=ink.rgb*(.765+.312*stain)*vec3(1.06,.914,.774);
  rLevel=.251+.126*groove+.124*(stain-.46)+.081*crease;
  if(!gl_FrontFacing){paint*=.301;substrate*=.3;rLevel+=.21;}
  diffuseColor.rgb=mix(substrate,paint,coverage);
  mLevel=mix(.965,.178,coverage);
`
function flaskHardware(base,cap,stage){
  const brushed=turned(stage.maps,0xdae0e3,.255)
  const silver=turned(stage.maps,0xd7d6d4,.213),dark=turned(stage.maps,0x7e8689,.35)
  torus(cap,21.1,.957,silver,0,0,0,168,22)
  torus(cap,20.965,.29,dark,-.717,0,0,168,10)
  // A rolled section below the thread and the inward return of the lip.
  lathe(cap,[[21.,-.26],[20.24,-.41],[20.07,-.98],[20.04,-1.94],[20.17,-2.05],[20.38,-1.31],[20.99,-1.02]],brushed)
  torus(base,31.8,1.105,brushed,0,0,0,156,16)
  lathe(base,[[0,2.28],[5,2.3],[14,2.19],[21,1.83],[27.7,.95],[29.4,.51],[29.92,-.15],[30.21,-.47],
    [31.7,-.93],[31.85,.19],[30.3,.58],[26,1.47],[22,2.1],[16.8,2.49],[8,2.74],[0,2.75]],brushed)
  torus(base,26.9,.17,dark,.96)
}
function helmetHardware(base,cap,stage,seed){
  const edge=turned(stage.maps,0x97958f,.303)
  const paint=physical(seed===52?0xf2aa18:0xcc3524,.19,.378,{clearcoat:.32,clearcoatRoughness:.205})
  torus(base,88.7,1.628,edge,0,0,0,288,20)
  torus(base,89.66,.703,paint,.358,0,0,288,16)
  lathe(cap,[[14.43,-.14],[14.4,.044],[10,.217],[5,.4],[0,.46]],paint,0,0,0,160)
  lathe(cap,[[0,.1],[12,-.053],[14.17,-.293]],edge)
}
export function makeVessel(stage,take){
  const {meta:d}=take,flask=d.id==='flask'
  const {piece}=stage.rig
  ram(stage,d.die,d.offset,flask?21:26)
  const base=group(piece),cap=group(piece)
  if(flask)flaskHardware(base,cap,stage)
  else helmetHardware(base,cap,stage,d.seed)
  const mount=seamRing(cap,(d.rings-1)*d.sides,d.sides),foot=seamRing(base,0,d.sides)
  const decal=flask?flaskPrint(d.seed):helmetPrint(d.seed)
  const coat=decorated(stage.maps,decal,d.id+'-2',{
    clearcoat:flask?.139:.378,clearcoatRoughness:flask?.286:.216,
    bumpMap:repeatMap(stage.maps.milledP,flask?1.4:3.6,flask?8.26:1.79,false),bumpScale:flask?.0067:.014
  },flask?steel:enamel)
  const draw=shellView(piece,take,coat,y=>y/d.H,p=>{mount(p);foot(p)})
  const side=macro(flask?
    {width:384,end:249,y:88,low:37,pitch:.18,final:.258,yaw:-.156,near:29,range:[.5,3.56]}:
    {width:278,end:261,y:40,low:27,pitch:.27,final:.201,yaw:-.168,near:45,range:[.39,2.66]})
  const start=d.events.find(e=>e.kind==='bottom').t
  const lift=d.events.find(e=>e.kind==='release').t
  function shot(s){
    const v=side(s)
    if(d.seed!==52)return v
    const down=smooth(start-(flask?1.84:1.59),start-.018,s.t)
    const up=Math.max(smooth(lift,d.seconds-.154,s.t),smooth(.1,flask?107:76,s.lift||0)*down)
    const low=down*(1-up)
    const fall=low*(flask?22.4:16.4)+up*(flask?26.6:21.35)
    v.target[1]-=fall;v.focal[1]-=fall
    v.eye[1]+=up*(flask?71:135)-low*(flask?156:101)-fall
    v.lens*=1.+(flask?.213:.148)*low+up*(flask?.166:.087)
    v.focal[2]+=low*(flask?8.:21.)
    return v
  }
  return {draw,shot,height:d.H,minWidth:flask?.568:.891,radius:flask?49:93,headRadius:d.die,headX:d.offset}
}
