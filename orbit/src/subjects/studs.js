import {T,TAU,sin,cos,clamp,group,mesh,geometry,cyl,torus,box,lerp,drawMap,physical,repeatMap,random,smooth} from '../../../src/core.js'
import {ram,macro,label,stroke} from './common.js'
import {dynamicSurface,keyed} from './deform.js'
import {finish} from './matter.js'
import {extrusion} from './billet.js'
const PI=Math.PI
function band(n,m,reverse=false){
  const index=new Uint32Array(n*(m-1)*6)
  for(let i=0;i<n;i++)for(let j=0;j<m-1;j++){
    const a=j*n+i,b=j*n+(i+1)%n,c=a+n,d=b+n
    index.set(reverse?[a,c,b,c,d,b]:[a,b,c,c,b,d],a*6)
  }
  return new T.BufferAttribute(index,1)
}
function marks(){
  const rand=random(836)
  return drawMap(1024,1024,(c,w,h)=>{
    c.fillStyle='#fefefd';c.fillRect(0,0,w,h);c.translate(w/2,h/2)
    label(c,'12.9',0,376,74,'#857e71',760)
    label(c,'P R',0,-391,72,'#857e71',720)
    for(let i=0;i<740;i++){
      c.rotate(rand(-.52,.52))
      const y=rand(-514,514)
      stroke(c,[[rand(-503,476),y],[rand(-296,441),y+rand(-.4,.4)]],'rgba(36,34,29,.034)',rand(.37,2.2))
    }
  })
}
function headShape(R,H){
  const n=432
  // Outer knurl, turned chamfers and six recessed flats. The socket has a
  // real bottom at 46% of the head depth and an internal edge bevel.
  const rows=[
    [0,0],[.91,0],[.967,.012],[.991,.041],[1,.07],[1,.15],
    [1,.192,.92],[1,.788,1],[1,.863],[.985,.921],[.929,.986],
    [.902,1],[.622,1],[.527,1,0,1],[.49,.973,0,1],[.476,.949,0,1],
    [.476,.61,0,1],[.468,.578,0,1],[.437,.544,0,1],[.39,.525,0,1],[0,.466]
  ]
  const p=[],uv=[],colors=[]
  for(const [k,[radius,height,tooth=0,hex=0]] of rows.entries())for(let j=0;j<n;j++){
    const t=TAU*j/n
    const f=(t+PI/6)%(PI/3)-PI/6
    const r=R*radius*(hex?1./cos(f):1)-tooth*(.027+.027*cos(t*108))
    const v=(k>=15?.182:k>=13?.666:k<3?.71:1.)*(1.-tooth*(.12+.1*cos(t*108)))
    p.push(r*sin(t),height*H,r*cos(t))
    uv.push(.5+sin(t)*r/(2*R),.5-cos(t)*r/(2*R))
    colors.push(v,v,v)
  }
  return geometry(p,band(n,rows.length),uv,null,colors)
}
function threadShape(R,step,L){
  const n=84,l=Math.ceil(L/step*12),p=[],uv=[],color=[]
  // One continuous helix. Revolving longitudinal rings alone makes a stack
  // of washers. The angular phase advances exactly one turn per pitch.
  for(let j=0;j<=l;j++)for(let i=0;i<n;i++){
    const theta=i*TAU/n,y=L*(j/l-1)
    const u=Math.abs((y/step+128-i/n)%1-.5)
    const flank=clamp((u-.071)/.329)
    const size=R-.561*step*flank-.36*smooth(-L+.592,-L,y)
    const v=.999-.321*flank-.18*smooth(-1.52,-.19,y)
    p.push(size*sin(theta),y,size*cos(theta))
    color.push(v,v*.994,v*.981)
    uv.push(i/n+.093*cos(theta),j/l)
  }
  return geometry(p,band(n,l+1),uv,null,color)
}
function block(stage,d){
  const {piece}=stage.rig,{maps}=stage
  const width=d.cell*d.nx,depth=d.cell*2,H=d.Y
  const mark=drawMap(2048,896,(c,w,h)=>{
    const rng=random(832)
    c.fillStyle='#f6f4ed';c.fillRect(0,0,w,h)
    for(let j=0;j<14000;j++){
      const x=rng(-8,w+8),y=rng(-21,h)
      c.fillStyle='rgba(78,72,63,'+rng(0,.08)+')'
      c.fillRect(x,y,rng(.16,1.23),rng(8,672))
    }
    // A few interrupted hairline drags over the vertical saw marks.
    for(let j=0;j<87;j++){
      const y=rng(0,h),x=rng(-56,w),l=rng(18,490),d=rng(-.34,.31)
      const a=rng(.017,.084)
      stroke(c,[[x,y],[x+.56*l,y+.56*l*d+rng(-.8,1.1)],[x+l,y+l*d]],'rgba(42,40,33,'+a+')',rng(.39,2.36))
      stroke(c,[[x,y+1],[x+l,y+l*d+1]],'rgba(255,255,255,'+a*2+')',rng(.26,1.4))
    }
    c.save();c.translate(127,743);c.rotate(-.012)
    c.scale(1.,1.06)
    const ink='#928d83'
    label(c,d.aluminum?'A L – 0 7':'C U – 0 4',0,0,61,ink,820,'left','Menlo,monospace')
    label(c,d.aluminum?'H 2 4   /   9 6':'R 2 2 0   /   7 2',432,1,45,ink,600,'left','Menlo,monospace')
    for(let i=0;i<9;i++)c.fillRect(1457+28*i,22,i%4===0?4:2,i%4===0?-58:-22)
    c.restore()
  })
  const color=d.aluminum?0xd0d6da:0xe39865
  const grit=repeatMap(maps.milledP,1.08,2.74,false)
  const sides=extrusion(piece,d,stage,color,mark)
  const tool=finish(stage,'pressed-stock-2',{
    color,metal:.952,rough:.284,options:{vertexColors:true,bumpMap:grit,bumpScale:.0062},
    varyings:'varying vec2 faceXY; varying vec3 stamp;',
    attributes:'attribute vec3 lap;',
    vertex:'faceXY=uv*76.-38.;stamp=lap;',
    paint:`
      vec3 p=vec3(faceXY.x,4.75,faceXY.y);
      // Overlapping fly-cutter passes, colour in the dragged material and
      // new burnishing where the bulged lip meets the underside of the die.
      float r=length(vec2(p.x+49.2,p.z+13.41));
      float cutter=grit(vec3(r*5.27,p.x*.16,12.29)).r;
      float oil=matter(p*.218).g;
      float film=turbulence(p*.712);
      float cold=stamp.x;
      float angle=stamp.y;
      float fine=grit(p*4.61).z;
      float gall=grit(vec3(angle,stamp.z*1.43,3.72)).g;
      float band=grit(vec3(stamp.z*3.44,1.7,angle*.13)).y;
      float scores=smoothstep(.56,.884,film+.219*fine-.16*oil);
      float transfer=smoothstep(.26,.98,cold);
      float h=.0036*cutter+.008*film-.006*scores+.0013*fine
         +cold*(.0122*band+.022*oil+.0081*gall-.007*scores);
      surfaceRough+=.113*(oil-.42)+.074*(cutter-.56)+.109*(1.-vColor.r)-.057*transfer+.05*scores;
      diffuseColor.rgb*=(.942+.09*film-.044*scores+.094*cutter)*mix(.97,1.19,transfer);
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,h);',
    post:'outgoingLight*=mix(.096,1.,clamp(vColor.r,0.,1.));'
  })
  return {tool,sides}
}
// Concentric material cells terminate at the exact boundary of their
// rectangular Voronoi regions. The outermost rings are fixed to the stock.
function lip(piece,d,layout,mat){
  const n=264,loops=91,count=n*loops,Y=d.Y,cell=d.cell
  const {x,z,bite}=layout
  const colors=new Float32Array(count*3),uv=new Float32Array(count*2)
  const g=geometry(new Float32Array(count*3),band(n,loops,true),uv,null,colors)
  const rgb=g.attributes.color.array,p=g.attributes.position.array,chart=g.attributes.uv.array
  mesh(piece,g,mat,x,0,z)
  const lap=new T.BufferAttribute(new Float32Array(count*3),3)
  g.setAttribute('lap',lap)
  const update=dynamicSurface(g,67)
  const noise=new Float32Array(n),sx=new Float32Array(n),sz=new Float32Array(n),reach=new Float32Array(n)
  for(let k=0;k<n;k++){
    const a=TAU*k/n
    sx[k]=sin(a);sz[k]=cos(a)
    noise[k]=.142*sin(3*a+bite*51.34)+.071*sin(9*a+bite*41.6)+.056*cos(17*a-bite*31.8)+.034*cos(39*a+bite*1.31)+.013*sin(59*a)
    reach[k]=cell*.5/Math.max(Math.abs(sx[k]),Math.abs(sz[k]))
  }
  const pilot=d.pilot
  let last=-1,volume=0
  return (push,head,blend,ridge,width,height,limit)=>{
    if(last===push)return volume
    last=push
    let pile=0
    for(let i=0;i<n;i++){
      let prevR=0,prevY=0
      const r0=pilot-.056,r1=ridge+noise[i]*(.124+.34*blend)
      const shoulder=d.seat+layout.stand-push
      const spread=.761*height*(1.0+noise[i]*1.844)
      const outline=d.cap+.029+Math.max(0,noise[i])*.12
      for(let j=0;j<loops;j++){
        const k=(j*n+i)*3,t=j/22
        let radius,y,polish=1
        if(j===0||j===1){
          radius=r0;y=Y-head-(j===0?.94:.061);polish=.322
        }else{
          const joint=lerp(r0+.038,outline-.199,blend)
          if(j<=22)radius=r0+(joint-r0)*(j-1)/21
          else if(j<30)radius=lerp(joint,r1+.162,(j-22)/8)
          else radius=lerp(r1+.162,reach[i],((j-30)/(loops-31))**1.29)
          const dist=(radius-r1)/(width*(1+noise[i]*.379+.123*sin(i*TAU/n*2.+bite*31.58)*blend))
          const outer=radius-d.cap
          const shade=smooth(d.R-.21,d.R+.74,radius)
          const zone=smooth(d.cap-.156,d.cap+.014,radius)
          const radial=lerp(shade,zone,blend)
          const rim=Math.exp(-(Math.max(0,dist)**2))*smooth(.999,.91,radius/reach[i])
          const baseOffset=Math.min(shoulder-.016,spread*.18*(1-blend))
          const free=(spread+.17*Math.min(1,push*.147)*noise[i])*rim
          const cap=limit+.118
          const raised=Math.min(cap,free)-.062*Math.exp(-Math.abs(cap-free)/.14)*rim
          const swell=baseOffset*(1-radial)+raised*radial
          y=Y+swell
          if(outer<-.078)y=Math.min(y,Y+shoulder-.014)
          const shadeUnder=1.-.448*Math.exp(-Math.max(0,Math.hypot(outer,Math.max(0,shoulder)))*.377)
          const root=1.-.471*Math.exp(-Math.max(0,radius-d.R)/1.14)
          const wall=.931+.087*Math.cos(7.*dist+noise[i]*5.)
          lap.array[k]=Math.min(1.,Math.max(0.,free-cap)+.54*rim)*radial
          lap.array[k+1]=i*.527
          lap.array[k+2]=radius
          polish=(1.-.51*(1-radial)+.153*blend*rim-.035*ridge*Math.exp(-Math.abs(dist)*4))*shadeUnder*root*lerp(1.,wall,rim)
          if(j===2)polish=.5
        }
        if(j>2)pile+=.5*(radius-prevR)*(Math.max(0,y-Y)*radius+Math.max(0,prevY-Y)*prevR)
        prevR=radius;prevY=y
        p[k]=radius*sx[i];p[k+2]=radius*sz[i];p[k+1]=y
        chart[(k/3)*2]=(x+p[k])/76+.5;chart[(k/3)*2+1]=(z+p[k+2])/76+.5
        rgb[k]=rgb[k+1]=rgb[k+2]=clamp(polish,.186,1.13)
      }
    }
    g.attributes.color.needsUpdate=true;g.attributes.uv.needsUpdate=true
    lap.needsUpdate=true
    update()
    const struck=PI*head*(d.cap*d.cap-(d.R-.28)**2)
    const engaged=PI*push*((d.R-.374)**2-d.pilot*d.pilot)
    volume=Math.max(0.,struck*.85+.32*engaged-pile*TAU/n)
    return volume
  }
}
export function makeStuds(stage,take){
  const {meta:d}=take,{maps,rig:{piece}}=stage
  const die=d.nx===3?53.2:49.1
  ram(stage,die,0,21.)
  const art=marks()
  const metal=d.aluminum?0x747a80:0xd3d7db
  const thread=physical(metal,.938,.264,{vertexColors:true,bumpMap:repeatMap(maps.milledP,1,1,false),bumpScale:.006})
  const cap=physical(metal,.926,.272,{vertexColors:true,map:art,bumpMap:art,bumpScale:.048,clearcoat:.116,clearcoatRoughness:.285})
  const dot=headShape(d.cap,d.seat)
  const bolt=threadShape(d.R,d.pitch,d.shank??d.Y-d.seat+.96)
  const {tool:top,sides}=block(stage,d)
  const parts=d.layout.map((q,i)=>{
    const o=group(piece,q.x,d.Y+q.stand,q.z)
    mesh(o,dot,cap);mesh(o,bolt,thread)
    torus(o,d.R+.15,.21,thread,-.398,0,0,104,12)
    return [o,lip(piece,d,q,top)]
  })
  const stand=new Float64Array(parts.length)
  const motion=keyed(take,'bolts',(i,[push,rotation,head,blend,ridge,width,height,limit])=>{
    const [o,update]=parts[i],q=d.layout[i]
    stand[i]=d.Y+q.stand-push;o.rotation.y=rotation
    sides.feed(i,update(push,head,blend,ridge,width,height,limit))
  })
  const loading=macro({width:199,end:181,y:d.Y,low:d.Y*.748,pitch:.214,final:.274,near:24,yaw:-.317,turn:-.229,range:[.46,4.11],distance:650})
  const shot=s=>{
    const frame=loading(s)
    const lift=Math.max(smooth(4.47,5.49,s.t),smooth(0.,43.,s.lift||0)*smooth(.6,2.6,s.t))
    frame.eye[1]+=261*lift;frame.eye[0]-=66*lift
    frame.target[1]-=2.3*lift
    frame.focal[1]+=7.6*lift
    return frame
  }
  function draw(s){
    motion(s,sides.apply)
    for(let k=0;k<parts.length;k++)parts[k][0].position.y=stand[k]+(s.metal?.[k]||0)
  }
  return {shot,draw,height:d.height,radius:59,headRadius:die,minWidth:.849}
}
