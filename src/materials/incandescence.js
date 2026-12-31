import {T,v3,PI,TAU,sin,cos,sqrt,exp,max,min,abs,random,clamp,lerp,smooth,mesh,geometry,pbr,drawMap} from '../core.js';
import {nr,nz,billetRadius as blankRadius,coreHeight as blankHeight,stand as base,dieWidth} from '../physics/steel-system.js';
import {distortion,ringAt,stride} from '../physics/millscale.js';

function patina(seed){
  const rng=random(seed+3312);
  return drawMap(1536,864,(c,w,h)=>{
    c.fillStyle='rgb(121,121,121)';c.fillRect(0,0,w,h);
    for(let i=0;i<=7;i++){
      const nx=12*2**i,ny=Math.ceil(nx*h/w);
      const canvas=document.createElement('canvas');canvas.width=nx+1;canvas.height=ny+1;
      let b=canvas.getContext('2d'),image=b.createImageData(nx+1,ny+1),data=image.data;
      for(let j=0;j<=ny;j++)for(let k=0;k<=nx;k++){
        let offset=4*(k+j*(nx+1));
        for(let v=0;v<3;v++)data[offset+v]=j===ny?data[k*4+v]:k===nx?data[j*(nx+1)*4+v]:rng(0,256);
        data[offset+3]=255;
      }
      b.putImageData(image,0,0);
      c.globalAlpha=[.72,.48,.41,.29,.22,.19,.19,.17][i];
      c.drawImage(canvas,.5,.5,nx,ny,0,0,w,h);
    }
  },true,false);
}

function finish(map,skin){
  const mat=pbr(skin?0x433f3a:0x493e39,skin? .51:.78,skin? .685:.48,{bumpMap:map,bumpScale:skin? .123:.086,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    const varying='varying vec2 thermal;\n';
    shader.vertexShader=varying+'attribute vec2 state;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nthermal=state;');
    shader.fragmentShader=varying+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 stone=texture2D(bumpMap,vBumpMapUv).rgb-vec3(.497);
      vec3 fine=texture2D(bumpMap,vBumpMapUv*3.88+vec2(.035,.41)).bgr-vec3(.497);
      float rough=(stone.g+.27*fine.g);
      float oxidation=stone.b+.46*fine.r;
      vec2 wearUv=vBumpMapUv+(stone.rg+fine.gb*.24)*.061;
      float stain=texture2D(bumpMap,wearUv*.67).g-.5;
      float scale=texture2D(bumpMap,wearUv*2.27).r-.5;
      float cloud=oxidation*.58+stain*.92-.47*scale+.35*rough;
      float crust=smoothstep(-.091,.114,cloud);
      float holes=smoothstep(.107,.192,rough+.64*fine.b-.6*scale);
      float tarnish=smoothstep(.069,.162,cloud+.23*rough-.26*fine.g);
      float cooling=mix(3.,85.,crust)+182.*tarnish;
      float hotK=max(396.,273.15+thermal.x+141.*rough+98.*oxidation-cooling*(1.-holes));
      // Wien form of the visible tail. White balance and exposure
      // remain fixed across the whole take, including released oxide.
      float invT=(1./1443.-1./hotK);
      vec3 hotRadiance=vec3(6.86,.882,.027)*exp(invT*vec3(22450.,26800.,31200.));
      float detail=clamp(thermal.y*(1.+1.36*stone.r+fine.b*.58),.023,1.37);
      float cosine=clamp(dot(normalize(vViewPosition),normal),0.,1.);
      float angular=.09+.91*(1.-pow(1.-cosine,2.38));
      totalEmissiveRadiance+=hotRadiance*detail*angular;
    `);
  };
  mat.customProgramCacheKey=()=>skin?'magnetite':'steel';
  return mat;
}

function make(parent,uv,indices,material){
  const n=uv.length/2;
  const g=geometry(new Float32Array(n*3),indices,uv,new Float32Array(n*3));
  g.setAttribute('state',new T.BufferAttribute(new Float32Array(n*2),2));
  const obj=mesh(parent,g,material);
  obj.frustumCulled=false;
  const {position,normal,state}=g.attributes;
  for(const a of [position,normal,state])a.setUsage(T.DynamicDrawUsage);
  return {position,normal,state,obj,commit(){
    position.needsUpdate=normal.needsUpdate=state.needsUpdate=true;
  }};
}
function shellRadius(q,y,height=blankHeight){
  const u=y/height;
  return .076*sin(q*9.+2.82*u)*sin(3.*q+6.96*u)+.032*cos(q*26.-u*9.8)+.021*sin(q*42.+u*23.1);
}
function wall(parent,mat,H,inner=false){
  const rows=nz*2,n=232;
  const uv=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    let k=j*(n+1)+i;
    uv.push(i/n,j/rows);
    if(i<n&&j<rows){
      if(inner)indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);
      else indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
    }
  }
  const g=make(parent,uv,indices,mat),q=new Float32Array(stride);
  const u=Array.from({length:n+1},(_,i)=>sin(TAU*i/n)),v=Array.from({length:n+1},(_,i)=>cos(TAU*i/n));
  return strip=>{
    for(let j=0;j<=rows;j++){
      const y0=H*j/rows;
      if(inner){
        const a=6*Math.floor(j*.5),b=6*Math.ceil(j*.5);
        for(let k=0;k<6;k++)q[k]=(strip.inner[a+k]+strip.inner[b+k])*.5;
      }else ringAt(strip.rings,y0,q,H);
      const edge=min(q[1]-base,strip.h+base-q[1]);
      for(let i=0;i<=n;i++){
        const k=j*(n+1)+i;
        const r=q[0]+(inner?-.627:1)*shellRadius(TAU*i/n,y0,H);
        g.position.setXYZ(k,u[i]*r,q[1],v[i]*r);
        g.normal.setXYZ(k,u[i]*q[4],q[5],v[i]*q[4]);
        g.state.setXY(k,q[2],.88+.17*smooth(0,1.7,edge));
      }
    }
    g.commit();
  };
}
function endFace(parent,mat,side,H,bore,R){
  const n=232,uv=[],indices=[];
  for(let j=0;j<=nr;j++)for(let i=0;i<=n;i++){
    let k=j*(n+1)+i,theta=TAU*i/n;
    const length=(bore+(R-bore)*j/nr)/R;
    uv.push(.5+length*.162*sin(theta),.5+length*.29*cos(theta));
    if(i<n&&j<nr){
      if(side)indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);
      else indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
    }
  }
  const g=make(parent,uv,indices,mat);
  return strip=>{
    const y=base+side*strip.h;
    for(let j=0;j<=nr;j++){
      let k=j*4+side*2;
      const rad=strip.caps[k],temp=strip.caps[k+1];
      for(let i=0;i<=n;i++){
        let id=j*(n+1)+i,theta=TAU*i/n;
        let r=rad+lerp(bore?-.627:0,1,j/nr)*shellRadius(theta,side*H,H);
        const u=sin(theta),v=cos(theta);
        g.position.setXYZ(id,u*r,y,v*r);
        g.normal.setXYZ(id,0,side?1:-1,0);
        g.state.setXY(id,temp,.79-.14*smooth(nr*.92,nr*.62,j)+.054*sin(j*.48+u));
      }
    }
    g.commit();
  };
}
function skin(parent,mat,mill,H,R){
  const arcWidth=TAU*R;
  let uv=[],ids=[];
  for(const f of mill.patches){
    const vertices=f.vertices=[[0,0],...f.outline];
    const n=vertices.length,k=f.start=uv.length/2;
    f.grain=f.outline.map(([x,y])=>sin(x*41+y*7.2)*.42+cos(17.*x-y*15.)*.31);
    for(let i=0;i<n;i++){
      const [x,y]=vertices[i];
      uv.push((x+f.x)/arcWidth,(y+f.y)/H);
      if(i>0)ids.push(k,k+i,k+(i===n-1?1:i+1));
    }
    for(let i=1;i<n;i++){
      const [x,y]=vertices[i];
      uv.push((x+f.x)/arcWidth,(y+f.y)/H);
      const u=k+i,v=k+(i===n-1?1:i+1),l=n-1;
      ids.push(u,u+l,v,v,u+l,v+l);
      if(i>1&&i<n-1)ids.push(k+n,k+l+i+1,k+l+i);
    }
  }
  const g=make(parent,uv,ids,mat),q=new Float32Array(stride);
  const {position,normal,state}=g;
  if(mill.stock){
    // Interpolate from the centre to each individual fracture edge. The
    // original thickness and the bonded area vary from scale to scale.
    const rind=new T.BufferAttribute(new Float32Array(3*position.count),3);
    for(const f of mill.patches){
      const n=f.vertices.length;
      for(let j=0;j<2*n-1;j++)
        rind.setXYZ(f.start+j,j===0?0:j<n?1:1.22,f.thick,f.flaw);
    }
    g.obj.geometry.setAttribute('rind',rind);
  }
  const point=v3(),quat=new T.Quaternion(),other=new T.Quaternion(),n=v3(),corner=v3();
  function flight(f,index,temp,gap){
    const a=f.poses,id=f.start;
    const t=clamp((index-f.birth)*(mill.pace||1),0,a.length/7-1),i=Math.floor(t)*7,j=min(a.length-7,i+7);
    const w=t-i/7;
    point.set(lerp(a[i],a[j],w),lerp(a[i+1],a[j+1],w),lerp(a[i+2],a[j+2],w));
    quat.fromArray(a,i+3).slerp(other.fromArray(a,j+3),w);
    if(mill.support&&t<a.length/7-1)mill.support(f,point,quat,gap);
    n.set(0,0,1).applyQuaternion(quat);
    const size=f.vertices.length;
    for(let k=0;k<size;k++){
      const [x,y]=f.vertices[k];
      let u=id+k,v=u+size-1;
      corner.set(x*f.sx,y*f.sy,f.thick*.5+(k?f.grain[k-1]*.059:.035)).applyQuaternion(quat).add(point);
      position.setXYZ(u,corner.x,corner.y,corner.z);
      normal.setXYZ(u,n.x,n.y,n.z);
      state.setXY(u,temp,k?f.tint*.71:f.tint);
      if(!k)continue;
      corner.addScaledVector(n,-f.thick);
      position.setXYZ(v,corner.x,corner.y,corner.z);
      normal.setXYZ(v,n.x,n.y,n.z);
      state.setXY(v,temp,f.tint*.8);
    }
  }
  function attached(f,strip,temp,open,loose){
    const size=f.vertices.length,a=strip.rings;
    const [sx,sy]=distortion(f,open,loose,a);
    const bevel=.002+open*.014;
    let y0=f.y;
    for(let j=0;j<size;j++){
      let [x,y]=f.vertices[j];
      const theta=f.theta+x*(1-bevel)*sx/R,yMat=clamp(y0+y*(1-bevel)*sy,0,H);
      ringAt(a,yMat,q,H);
      const u=sin(theta),v=cos(theta);
      const fade=smooth(.018,.63,min(q[1]-base,strip.h+base-q[1]));
      let curl=loose*(.083+.114*loose)*(1.-(x*f.turn+y*f.curl)/f.radius);
      const grain=j?f.grain[j-1]:0;
      const r0=q[0]+shellRadius(theta,yMat,H);
      const height=fade*(.037+f.thick+curl+(j?grain*.037:.023+.081*loose));
      const z=height*q[4]+r0;
      const h=clamp(q[1]+height*q[5],base+.001,base+strip.h-.001);
      const k=f.start+j;
      position.setXYZ(k,z*u,h,z*v);
      normal.setXYZ(k,u*q[4]+v*grain*.22,q[5]+grain*.21,v*q[4]-u*grain*.22);
      const surface=lerp(q[2],temp,fade*(j? .375:.659));
      state.setXY(k,surface+(j?grain*21:-8*loose),f.tint*(j?1.-.033*open-.07*loose:1));
      if(!j)continue;
      const l=k+size-1;
      const under=r0-.037*q[4];
      position.setXYZ(l,u*under,q[1]-.037*q[5],v*under);
      normal.setXYZ(l,u*q[4],q[5],v*q[4]);
      state.setXY(l,surface-7,.932*f.tint);
    }
  }
  return (strip,index,first,last,w,free,gap,thermal)=>{
    let j=0;
    for(const f of mill.patches){
      let temp=lerp(first[j],last[j],w)/32;
      const u=first[j+1],v=last[j+1];
      const progress=free?.[j>>1]??-1;
      const clock=progress<0?index:min(mill.states.length-1,progress*mill.fps);
      if(clock>=f.birth){
        if(free&&abs(clock-index)>.000001){
          const a=Math.floor(clock),b=min(mill.states.length-1,a+1);
          temp=lerp(mill.states[a][j],mill.states[b][j],clock-a)/32;
        }
        if(thermal)temp=thermal.flake(f,j>>1,temp,clock,index);
        flight(f,clock,temp,gap);
      }
      else {
        if(thermal)temp=thermal.flake(f,j>>1,temp,clock,index);
        attached(f,strip,temp,lerp(u&255,v&255,w)/255,lerp(u>>8,v>>8,w)/255);
      }
      j+=2;
    }
    g.commit();
  };
}

export function billetSurface(parent,mill,glow,coat){
  const {height:H=blankHeight,radius:R=blankRadius,bore=0}=mill.stock||{};
  const map=coat?null:patina(mill.seed);
  const body=coat?coat('steel'):finish(map,false);
  const cap=coat?coat('face'):body;
  const oxide=coat?coat('scale'):finish(map,true);
  const parts=[wall(parent,body,H),endFace(parent,cap,0,H,bore,R),endFace(parent,cap,1,H,bore,R),skin(parent,oxide,mill,H,R)];
  const strip={rings:new Float32Array(stride*(nz+1)),caps:new Float32Array(4*(nr+1)),heat:new Float32Array(2*dieWidth)};
  if(bore){strip.inner=new Float32Array(6*(nz+1));parts.push(wall(parent,coat?coat('bore'):body,H,true));}
  const buffers=bore?['rings','caps','heat','inner']:['rings','caps','heat'];
  const radiance=new T.PointLight(0xff590c,2100,168,2);
  parent.add(radiance);
  let last=-1,stamp=-1,give=-1;
  return s=>{
    const revision=s.detached?.version??-1;
    const lift=s.spring||0;
    if(last===s.i&&revision===stamp&&give===lift)return;
    stamp=revision;give=lift;
    last=s.i;
    const t=clamp(last,0,mill.strips.length-1),i=Math.floor(t),j=min(i+1,mill.strips.length-1),w=t-i;
    const a=mill.strips[i],b=mill.strips[j];
    strip.h=lerp(a.h,b.h,w);
    for(const key of buffers){
      const p=strip[key],x=a[key],y=b[key];
      for(let j=0;j<p.length;j++)p[j]=lerp(x[j],y[j],w);
    }
    if(lift>0){
      const factor=1+lift/strip.h;
      for(const arr of [strip.rings,strip.inner]){
        if(!arr)continue;
        for(let j=1;j<arr.length;j+=arr===strip.rings?stride:6)
          arr[j]=base+(arr[j]-base)*factor;
      }
      strip.h+=lift;
    }
    const thermal=s.detached?.thermal?.time?s.detached.thermal:null;
    thermal?.wear(strip);
    // Skin temperature weighted by the lateral area of each frustum.
    // The fresh bore, two end caps and flaking oxide are excluded.
    if(coat){
      const r=strip.rings;
      let area=0,weighted=0;
      for(let k=stride;k<r.length;k+=stride){
        const a=k-stride,da=(r[k]+r[a])*Math.hypot(r[k]-r[a],r[k+1]-r[a+1]);
        area+=da;weighted+=da*(r[k+2]+r[a+2])*.5;
      }
      glow.temperature=weighted/max(.00001,area);
    }
    for(const draw of parts)draw(strip,t,mill.states[i],mill.states[j],w,s.detached?.part,s.gap,thermal);
    radiance.position.set(0,base+strip.h*.49,0);
    let lamp=0;
    for(let j=0;j<=nz;j++)lamp+=exp(22450*(1./1443-1./(strip.rings[j*stride+2]+273.15)));
    const amount=lamp/(nz+1);
    radiance.intensity=(coat?314:2800)*amount*sqrt(strip.h/H);
    glow.body.value.set((s.widest||R)*.994,strip.h,amount*2.02,amount*1.9);
    glow.gap.value=max(0,s.gap-strip.h-base);
  };
}

// Approximate the apparent solid angle of the incandescent sidewall
// from a point on a rough die. The reflected direction moves with the
// camera. Lift-off, surface cooling and local furnace scale affect both
// dies; the edge is not painted orange.
export function contactFinish(source,upper,glow){
  const mat=source.clone();
  mat.onBeforeCompile=shader=>{
    shader.uniforms.thermalBody=glow.body;
    shader.uniforms.dieGap=glow.gap;
    const varying='varying vec3 dieLocal;\n';
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ndieLocal=position;');
    shader.fragmentShader=varying+'uniform vec4 thermalBody;uniform float dieGap;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float dieRadius=length(dieLocal.xz);
      float sourceRadius=thermalBody.x;
      float coreHeight=thermalBody.y;
      float clearance=${upper?'dieGap':'0.'};
      float horizontal=max(.0,dieRadius-sourceRadius);
      float df=length(vec2(horizontal,clearance));
      float sinA=sourceRadius/max(sourceRadius,dieRadius);
      float facing=${upper?'1.-smoothstep(.2,1.07,dieLocal.y)':'smoothstep(11.03,11.87,dieLocal.y)'};
      vec3 V=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      float rayTime=clamp(-dot(dieLocal.xz,R.xz)/max(.003,dot(R.xz,R.xz)),0.,215.);
      vec2 target=dieLocal.xz+rayTime*R.xz;
      float blur=1.23+rayTime*mix(.092,.48,roughnessFactor);
      float ht=${upper?'-R.y':'R.y'}*rayTime-clearance;
      float aimed=(1.-smoothstep(sourceRadius-blur,sourceRadius+blur,length(target)))*
        smoothstep(-blur,blur,ht)*(1.-smoothstep(coreHeight-blur,coreHeight+blur,ht));
      float energy=mix(thermalBody.z,thermalBody.w,${upper?'1.':'0.'});
      float hotWall=exp(-df*.054)*sinA*(.025+facing*.79);
      float outward=dot(inverseTransformDirection(normal,viewMatrix),normalize(vec3(dieLocal.x,.0001,dieLocal.z)));
      float visible=1.-smoothstep(.011,.63,outward);
      float brightness=energy*max(.0,.31*hotWall+1.27*visible*aimed*exp(-rayTime*.015));
      float micro=clamp(.27+dot(diffuseColor.rgb,vec3(1.18))-.17*roughnessFactor,.12,1.42);
      float polish=.5+.5*cos(16.7*dieRadius+.52*dieLocal.z)*exp(-3.*fwidth(dieRadius));
      outgoingLight*=mix(1.,.677+.092*polish,facing);
      outgoingLight+=vec3(1.,.15,.011)*brightness*micro;
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey=()=>upper?'hot-upper':'hot-lower';
  return mat;
}
