import {T} from '../../../src/core.js'
import {volume} from '../subjects/matter.js'

// Integrate suspended clay in the rig's coordinate system. Clip against
// the true visible depth of machine and rubble, also during orbit and tilt.
const library=`
  uniform highp sampler3D airCell;
  uniform highp sampler3D airModulation;
  uniform vec4 airSize;
  uniform vec4 airState;
  uniform vec3 airMineral;
  vec3 clayInAir(vec2 p,float limit,vec3 image,float seed){
    if(airState.x<=0.)return image;
    vec3 eye=worldView[3].xyz;
    vec3 ray=mat3(worldView)*at(p,1.);
    vec3 scale=airSize.xyz;
    vec3 origin=eye/scale+vec3(.5,0.,.5);
    vec3 heading=ray/scale;
    vec3 nearBox=-origin/heading,farBox=(1.-origin)/heading;
    vec3 start=min(nearBox,farBox),stop=max(nearBox,farBox);
    float front=max(clip.x,max(start.x,max(start.y,start.z)));
    float back=min(limit,min(stop.x,min(stop.y,stop.z)));
    if(front>=back)return image;
    float dt=(back-front)/32.;
    float optical=0.,total=0.;
    vec3 pos=origin+heading*(front+(.5+.94*seed)*dt);
    for(int j=0;j<32;j++){
      vec2 dust=textureLod(airCell,pos,0.).rg;
      float d=mix(dust.x*dust.x,dust.y*dust.y,airState.y);
      if(d>.0000006){
        vec3 spot=(pos-vec3(.5,0.,.5))*scale;
        float clearance=1.-smoothstep(airState.z-3.,airState.z+2.,spot.y);
        float radius=length(spot.xz);
        float inside=1.-smoothstep(airState.w-4.,airState.w+5.,radius);
        vec3 flow=spot*vec3(.0028,.0031,.0027)-vec3(.014,.03,.016)*airSize.w;
        vec4 vortex=textureLod(airModulation,flow,.0);
        vec4 fine=textureLod(airModulation,1.66*flow+.027*vortex.xyz,.0);
        float mist=(.51+.49*vortex.x+.336*fine.z+.145*vortex.y);
        float edge=min(min(pos.x,1.-pos.x),min(pos.z,1.-pos.z));
        float grain=d*(1.-inside*(1.-clearance))*mist*smoothstep(.0,.032,edge);
        optical+=grain;
        total+=grain*(.927+.36*pos.y-.498*inside);
      }
      pos+=dt*heading;
    }
    float amount=1.-exp(-airState.x*length(ray)*dt*optical);
    return mix(image,airMineral*(total/(optical+.0000001)),amount);
  }
`
export function drifting(stage,dust,color){
  const shader=stage.lens.quad.material,u=shader.uniforms
  if(!u.airState){
    Object.assign(u,{airCell:{value:null},airModulation:{value:volume(stage)},airSize:{value:new T.Vector4()},
      airState:{value:new T.Vector4()},airMineral:{value:new T.Color()}})
    shader.fragmentShader=shader.fragmentShader.replace('void main(){',library+'\nvoid main(){')
      .replace('vec2 v=p-.5;',`
        radiance=clayInAir(p,center,radiance,fract(a*.8727)-.5);
        vec2 v=p-.5;
      `)
    shader.needsUpdate=true
  }
  const {meta,cloud,stamps,fallen}=dust
  const [x,y,z]=meta.size,count=x*y*z
  const grid=new Uint8Array(count*2)
  const texture=new T.Data3DTexture(grid,x,y,z)
  texture.format=T.RGFormat;texture.type=T.UnsignedByteType
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.unpackAlignment=1;texture.needsUpdate=true
  u.airCell.value=texture
  u.airSize.value.set(x*meta.grid,y*meta.grid,z*meta.grid,0)
  u.airMineral.value.set(color)
  const {pad}=meta,n=pad*pad,deposit=new Uint8Array(n*2)
  const table=new T.DataTexture(deposit,pad,pad,T.RGFormat,T.UnsignedByteType)
  table.magFilter=table.minFilter=T.LinearFilter;table.needsUpdate=true
  stage.mineral.layer.value=table
  stage.mineral.tint.value.copy(u.airMineral.value)
  let last=-1
  const pair=(map,values,k,span)=>{
    const dst=map.image.data
    for(let j=0,a=k*span,b=a+span;j<span;j++,a++,b++){
      dst[2*j]=values[a];dst[2*j+1]=values[b]
    }
    map.needsUpdate=true
  }
  return {
    draw(s,radius){
      let i=0,j=stamps.length-1
      while(j>i+1){
        const k=(i+j)>>1
        if(s.i>=stamps[k])i=k
        else j=k
      }
      if(i!==last){
        pair(texture,cloud,i,count)
        pair(table,fallen,i,n)
        last=i
      }
      const alpha=Math.min(1,Math.max(0,(s.i-stamps[i])/(stamps[j]-stamps[i])))
      const air=s.live?.air||0
      u.airSize.value.w=s.t+air
      u.airState.value.set(i===0?0:.089*Math.exp(-air*1.72),alpha,s.gap,radius)
      stage.mineral.mix.value.set(i===0?0:.64,alpha)
    },
    dispose(){
      table.dispose();texture.dispose()
      stage.mineral.layer.value=null
      stage.mineral.mix.value.x=0
      u.airCell.value=null;u.airState.value.x=0
    }
  }
}
