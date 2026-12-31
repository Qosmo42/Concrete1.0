import {T,TAU,sin,cos,clamp,group,mesh,geometry,markGeometry,smooth,drawMap,physical,repeatMap,random,v3} from '../../../src/core.js'
import {dynamicSurface} from './deform.js'
import {ram,macro,stroke,label} from './common.js'

// A blank with a struck field, polished relief, protective rim and milled
// edge, all parameterised in the material coordinates of the unworked token.
function coinDie(index){
  const n=1536
  const tex=drawMap(n,n,(c,w,h)=>{
    c.fillStyle='black';c.fillRect(0,0,w,h);c.translate(w/2,h/2)
    const circle=(r,th,col)=>{
      c.strokeStyle=col;c.lineWidth=th;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke()
    }
    function arcText(text,r,size,a1,a2){
      let k=0
      for(const letter of text){
        const a=a1+(a2-a1)*k++/(text.length-1)
        c.save();c.rotate(a);label(c,letter,0,-r,size,'#bababa',720,'center','Georgia,serif');c.restore()
      }
    }
    circle(665,13,'#9b9b9b');circle(636,4,'#aaaaaa');circle(477,4,'#898989')
    for(let j=0;j<102;j++){
      const a=j*TAU/102
      const g=c.createRadialGradient(634*sin(a),634*cos(a),0,634*sin(a),634*cos(a),13.5)
      g.addColorStop(0,'#eeeeee');g.addColorStop(.49,'#a0a0a0');g.addColorStop(1,'#303030')
      c.fillStyle=g;c.beginPath();c.arc(637*sin(a),637*cos(a),13.6,0,TAU);c.fill()
    }
    arcText('W O R K S H O P   ·   T O K E N',553,82,-1.828,1.828)
    arcText('1 9 8 6',-542,87,.523,-.523)
    const circlePattern=(r,w,h)=>{
      for(let j=0;j<61;j++){
        c.save();c.rotate(j*TAU/61)
        c.strokeStyle='#3b3b3b';c.lineWidth=3;c.beginPath();c.ellipse(r,0,w,h,Math.PI*.22,0,TAU);c.stroke()
        c.restore()
      }
    }
    circlePattern(418,49,28)
    for(const sign of [-1,1]){
      c.save();c.scale(sign,1)
      c.lineWidth=15;c.strokeStyle='#9b9b9b';c.beginPath()
      c.moveTo(-122,396);c.bezierCurveTo(216,357,494,122,318,-266);c.stroke()
      for(let j=0;j<13;j++){
        const f=j/12,a=1.49*f-.88
        const x=353*cos(a),y=-373*sin(a)
        c.save();c.translate(x,y);c.rotate(-a-.37)
        for(const q of [-1,1]){
          c.save();c.scale(q,1)
          c.fillStyle='#b4b4b4';c.beginPath();c.moveTo(7,4)
          c.quadraticCurveTo(6,-60,63,-83);c.quadraticCurveTo(73,-25,7,4);c.fill()
          stroke(c,[[11,-2],[52,-68]],'#858585',4.5);c.restore()
        }
        c.restore()
      }
      c.restore()
    }
    label(c,index===0?'1':index===1?'5':'2',0,-28,676,'#e9e9e9',750,'center','Georgia,serif')
    label(c,'P   L',0,260,81,'#d1d1d1',720,'center','Georgia,serif')
    c.filter='blur(2.2px)';c.globalAlpha=.79;c.drawImage(c.canvas,-w/2,-h/2)
  },false,false)
  tex.anisotropy=16
  const bytes=tex.image.getContext('2d').getImageData(0,0,n,n).data
  return {tex,read(x,y){
    const i=Math.min(n-1,Math.max(0,Math.round((.5+.5*x)*(n-1))))
    const j=Math.min(n-1,Math.max(0,Math.round((.5+.5*y)*(n-1))))
    return bytes[(i+j*n)*4]/255
  }}
}
function alloy(maps,m,die){
  const mat=physical([0xd8dee2,0xde956f,0xebca77][m],.967,.26,{
    bumpMap:die.tex,bumpScale:.016,clearcoat:.068,clearcoatRoughness:.24,
    roughnessMap:repeatMap(maps.milledP,1.21,2.31,false)
  })
  mat.onBeforeCompile=s=>{
    s.uniforms.dieTexture={value:die.tex}
    s.uniforms.patina={value:maps.milledP}
    s.vertexShader='varying vec3 wearLevel; attribute vec3 wear;\n'+s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwearLevel=wear;')
    s.fragmentShader='varying vec3 wearLevel; uniform sampler2D dieTexture;uniform sampler2D patina;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        float ridges=wearLevel.y;
        float fold=wearLevel.z;
        vec2 uvw=vBumpMapUv;
        float strike=texture2D(dieTexture,uvw).r*(1.-ridges);
        float pat=texture2D(patina,uvw*vec2(.79,1.07)).r;
        float fine=texture2D(patina,uvw*vec2(3.19,2.07)).g;
        float scuff=smoothstep(.7,.961,.67*fine+.46*pat);
        diffuseColor.rgb*=wearLevel.x*(.524+.557*pat+.192*fine+.193*strike);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.791,.702,.585),.233*scuff);
        diffuseColor.rgb*=1.-ridges*.06*(1.-fold);
      `).replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=.272-.11*strike+.253*(pat-.5)+.133*(fine-.5)-.051*fold+.091*scuff;
      `).replace('#include <opaque_fragment>',`
        outgoingLight*=mix(.13,1.,wearLevel.x);
        #include <opaque_fragment>
      `)
  }
  mat.customProgramCacheKey=()=> 'minted-face-'+m
  return mat
}
function makeCoin(piece,coin,die,material){
  const side=coin.n*(coin.outer?6:4),rings=[]
  const add=(v,r,base=0,th=0,b=0,occl=1,detail=0)=>rings.push({v,r,base,th,b,occl,detail})
  // v measured from the center in half-heights. r is the neutral radius.
  for(let k=0;k<2;k++){
    const flip=k?1:-1,start=rings.length
    const face=k&&coin.outer
    const grade=face?83:6
    for(let j=0;j<=grade;j++)add(flip,.877*j/grade,1,0,0,face?1:.64,face?.81:0.)
    add(flip,.891,.93,0,0,face?.97:.68)
    add(flip,.907,.31,0,0,face?.9:.72)
    add(flip,.916,.05,0,0,face?.98:.72)
    add(flip,.931,0,0,0,face?1:.78)
    add(flip,.962,0,0,.09,face?1:.76)
    add(flip,.974,.021,.005,.21,.8)
    add(flip*.982,.988,.106,.044,.5,.78)
    add(flip*.962,.996,.146,.44,.77,.738)
    add(flip*.929,1.,.013,.87,1.,.769)
    add(flip*.828,1.,0,1,1.,.927)
    add(flip*.651,1.,0,1,1.)
    add(flip*.328,1.,0,1,1.)
    if(k)rings.push(...rings.splice(start).reverse())
    else add(0,1.,0,1,1.)
  }
  const vCount=rings.length*side
  const positions=new Float32Array(vCount*3),index=new Uint32Array((rings.length-1)*side*6)
  const uv=new Float32Array(vCount*2),wear=new Float32Array(vCount*3)
  const axial=new Float32Array(vCount),cosine=new Float32Array(side),sine=new Float32Array(side)
  const detail=new Float32Array(side),lobes=new Float32Array(side),groove=new Float32Array(side)
  for(let i=0;i<side;i++){
    const a=i*TAU/side
    cosine[i]=cos(a);sine[i]=sin(a)
    groove[i]=.5+.5*cos(coin.n*a)
    lobes[i]=.017*cos(3*a-4.3*coin.texture)+.018*sin(2*a+.74*coin.slot)+.011*cos(5*a-.82*coin.slot)+.003*sin(a*11+.31*coin.slot)
    detail[i]=.0084*sin(19*a)+.0079*cos(47*a+.556*coin.slot)+.0131*cos(8*a+coin.angle)
    for(let j=0;j<rings.length;j++){
      const row=rings[j]
      const k=j*side+i,x=cosine[i]*row.r,z=sine[i]*row.r
      uv[k*2]=x*.5+.5;uv[k*2+1]=.5-z*.5
      axial[k]=(row.base-(row.detail?row.detail*die.read(x,z):0))*coin.rim
      wear[k*3]=row.occl*(1.-.179*row.th*groove[i])
      wear[k*3+1]=row.b
      if(j>0){
        const a=k-side,b=(j-1)*side+(i+1)%side
        index.set([a,k,b,b,k,b+side],6*a)
      }
    }
  }
  const g=geometry(positions,new T.BufferAttribute(index,1),uv)
  g.setAttribute('wear',new T.BufferAttribute(wear,3))
  const o=mesh(piece,g,material),p=g.attributes.position.array
  const updateNormals=dynamicSurface(g,27)
  o.frustumCulled=false
  // Shared contact height field on the interfaces. Both mating surfaces
  // evaluate the same world coordinates. Outer dies remain planar.
  const rand=random(237+coin.slot*3301)
  const aged=rand(.77,1.06)
  const flavor=coin.slot%5,polished=flavor===1||flavor===4
  function wave(j){
    const rnd=random(1788+j*5141+coin.column*788)
    return [rnd(-.28,.28),rnd(-.21,.21),rnd(-.144,.144),rnd(-.124,.124)]
  }
  const below=wave(coin.slot),above=wave(coin.slot+1)
  const span=(coin.pair?8.58:11.19)*1.35
  function delta(q,X,Z){
    const d=q[0]*X+q[1]*Z+q[2]*(X*X-Z*Z)+q[3]*X*Z*2
    return d/Math.sqrt(1.+d*d*3.41)
  }
  // Independently preserve each blank's metal volume. An interface has
  // a shared, curved height field in table coordinates. When two stacks
  // drift, integrating it from the original stack axis silently transfers
  // metal from a lower coin to its neighbour. Integrate on the moving
  // disk instead. Keep the common contact field and solve only for radius.
  const shift=coin.column===0&&coin.pair?10:coin.pair?-10:0
  const sectors=24,spokes=[]
  for(let u=0;u<sectors;u++){
    const angle=TAU*u/sectors
    const i=Math.round(side*u/sectors)
    spokes.push([cos(angle),sin(angle),lobes[i]])
  }
  for(const [j,row] of rings.entries()){
    let cut=0
    for(let i=0;i<side;i++)cut+=axial[j*side+i]
    row.recess=Math.sign(row.v)*cut/side
    const lat=row.v*clamp(1.-.015*row.b)
    row.bulge=.333-lat*lat
  }
  let stock=0
  function integral(radius,x,z,c,d,load,crush){
    let total=0
    for(let i=0;i<sectors;i++){
      const [u,v,lobe]=spokes[i],U=(c*u+d*v)/span,W=(c*v-d*u)/span
      const radial=radius*(1.+crush*lobe)
      let oldR=0,oldY=0
      for(const row of rings){
        const r=row.factor*radial-row.groove
        const X=x+U*r,Z=z+W*r
        const a=coin.slot===0?0:delta(below,X,Z)
        const b=coin.outer?0:delta(above,X,Z)
        const y=row.neutral+load*.255*((1-row.v)*a+(1+row.v)*b)
        // Frustum integral, dropping the common angular factor. The
        // outer face includes the lettering, raised rim and reed recess.
        total+=(y-oldY)*(r*r+r*oldR+oldR*oldR)
        oldY=y;oldR=r
      }
    }
    return total
  }
  let last=-1,pressure=-1,prevLoad=-1,origin=0,azimuth=0,stamp=-1,depth=0,feed=0
  return (x,y,z,h,r,e,relief,angle,load)=>{
    o.position.set(x,y,z);o.rotation.y=angle
    if(last===h&&pressure===e&&load===prevLoad&&origin===x&&azimuth===angle&&stamp===relief&&depth===z&&feed===r)return o
    origin=x;azimuth=angle;stamp=relief;depth=z;feed=r
    last=h;pressure=e;prevLoad=load
    const c=cos(angle),d=sin(angle)
    const crush=clamp(e/.612)
    const reedDepth=(polished?.0011:.01201)*coin.r*(.113+.887*Math.exp(-5.861*e))*(.66+.34*relief)
    const hump=.038*crush
    let edge=-Infinity
    for(const row of rings){
      row.factor=row.r*(1.+hump*row.bulge)/Math.sqrt(1.+hump*hump*.0889)
      row.neutral=row.v*h*.5-row.recess*relief
      row.groove=.5*reedDepth*row.th*row.r
    }
    for(let pass=0;pass<2;pass++){
      const volume=integral(r,(x+shift)/span,z/span,c,d,load,crush)
      if(!stock){stock=volume;break}
      const ratio=Math.sqrt(stock/volume)
      r*=ratio
      if(Math.abs(ratio-1)<.0002)break
    }
    for(let j=0;j<rings.length;j++){
      const row=rings[j]
      const radius=row.factor*r
      for(let i=0;i<side;i++){
        const k=j*side+i
        const m=radius*(1.+crush*lobes[i])+row.r*(detail[i]*(1.+crush*1.41)-reedDepth*row.th*groove[i])
        p[k*3]=m*cosine[i]
        p[k*3+2]=m*sine[i]
        const along=(c*cosine[i]+d*sine[i])*m
        if(coin.pair&&row.r>.93)edge=Math.max(edge,coin.column?-along:along)
        const X=(x+shift+along)/span
        const Z=(z+(c*sine[i]-d*cosine[i])*m)/span
        const low=coin.slot===0?0:delta(below,X,Z),high=coin.outer?0:delta(above,X,Z)
        const plane=(low*(.5-.5*row.v)+high*(.5+.5*row.v))*.51*load
        p[k*3+1]=row.v*h*.5-Math.sign(row.v)*axial[k]*relief+plane
        wear[k*3]=aged*row.occl*(1.-(polished?.018:.235)*row.th*groove[i]*(1.-.73*crush))
        wear[k*3+2]=crush
      }
    }
    g.attributes.wear.needsUpdate=true
    updateNormals(false)
    o.userData.inner=edge
    return o
  }
}
export function makeCoins(stage,data){
  const {meta,layers}=data,{piece}=stage.rig
  const die=meta.dual?36:24.7
  ram(stage,die,0,16)
  const steel=[0,1,2].map(k=>coinDie(k)),mats=steel.map((q,i)=>alloy(stage.maps,i,q))
  const draw=meta.coins.map(d=>makeCoin(piece,{...d,pair:meta.dual},steel[d.mat],mats[d.mat]))
  const span=draw.length*8
  const move=macro(meta.dual?
    {width:78,end:76,y:16.6,low:10.1,pitch:.218,final:.287,yaw:.182,near:7,distance:572,range:[.53,3.63]}:
    {width:108,end:83,y:25.5,low:15.6,pitch:.164,final:.246,yaw:-.139,near:9,distance:608,range:[.5,3.75]})
  const shot=s=>{
    const frame=move(s)
    const inspection=Math.max(smooth(meta.seconds-1.29,meta.seconds-.44,s.t),
       smooth(.0,27.,s.lift||0)*smooth(.63,2.,s.t))
    frame.lens*=1.-inspection*(meta.dual?.169:.064)
    frame.target[1]-=inspection*(meta.dual?2.1:3.7)
    frame.eye[1]+=161*inspection
    frame.eye[0]-=36*inspection
    return frame
  }
  const scale=data.tables.layers.scale,v=new Float64Array(8)
  const pack=new Float64Array(2),placed=[]
  return {radius:die,height:meta.height,headRadius:die,shot,minWidth:meta.dual?.83:.555,
    draw(s){
      const k=Math.floor(s.i),w=s.i-k
      let a=k*span,b=Math.min(a+span,layers.length-span)
      const load=smooth(.095,.91,s.work/data.meta.energy)
      // The independently quantized layer heights may add up to a few
      // microns more than the ram gap. Share that residual through the
      // loaded column, leaving separated coins free to spring back.
      pack.fill(0)
      for(let j=0;j<draw.length;j++){
        const offset=j*8+3
        const height=(layers[a+offset]+w*(layers[b+offset]-layers[a+offset]))*scale[3]
        pack[meta.coins[j].column]+=height+(s.metal?.[j]||0)
      }
      for(let i=0;i<pack.length;i++)pack[i]=pack[i]>s.gap?s.gap/pack[i]:1
      let base=0,j=0
      for(const update of draw){
        for(let i=0;i<8;i++,a++,b++)v[i]=(layers[a]+w*(layers[b]-layers[a]))*scale[i]
        if(!meta.coins[j].slot)base=0
        v[3]=(v[3]+(s.metal?.[j]||0))*pack[meta.coins[j].column]
        v[1]=base+v[3]*.5
        base+=v[3];j++
        placed[j-1]=update(...v,load)
      }
      if(meta.dual){
        // The two columns spread over the face independently. Their
        // inward-facing lobes can touch before the nominal radii do.
        // Translate each entire column by the same opposite increment.
        // The shared warped contact planes within each stack stay mated.
        let left=-Infinity,right=Infinity
        for(let i=0;i<placed.length;i++){
          const o=placed[i]
          if(meta.coins[i].column)right=Math.min(right,o.position.x-o.userData.inner)
          else left=Math.max(left,o.position.x+o.userData.inner)
        }
        const offset=.5*Math.max(0,left-right+.006)
        if(offset>0)for(let i=0;i<placed.length;i++)placed[i].position.x+=meta.coins[i].column?offset:-offset
      }
    }}
}
