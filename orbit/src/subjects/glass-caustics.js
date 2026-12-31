import {T,mesh,clamp} from '../../../src/core.js'

// Irradiance plus the first angular moment of the light arriving at each
// point of the bed. Only the two nearest visibility layers reside in GL.
// The view direction and microfacet response are always evaluated live.
export function glassCaustics(parent,stage,data){
  const {beam:{meta:{tile,span,side,gaps,states},offsets,keys,power,direction}}=data
  const length=side**2*4,cols=side/tile
  function texture(){
    const t=new T.DataTexture(new Uint8Array(length),side,side,T.RGBAFormat,T.UnsignedByteType)
    t.magFilter=t.minFilter=T.LinearFilter
    return t
  }
  function slot(){return {rgb:texture(),moment:texture(),index:-1}}
  const layers=[slot(),slot()]
  function unpack(layer,k){
    if(layer.index===k)return
    const L=layer.rgb.image.data,W=layer.moment.image.data
    L.fill(0);W.fill(0)
    for(let j=offsets[k];j<offsets[k+1];j++){
      const u=keys[j],x=(u%cols)*tile,z=Math.floor(u/cols)*tile
      let dst=(z*side+x)*4,src=j*tile*tile*4
      for(let r=0;r<tile;r++){
        L.set(power.subarray(src,src+tile*4),dst)
        W.set(direction.subarray(src,src+tile*4),dst)
        src+=tile*4;dst+=side*4
      }
    }
    layer.rgb.needsUpdate=layer.moment.needsUpdate=true
    layer.index=k
  }
  const uniforms={bed:{value:stage.maps.anvilP},gap:{value:0},corona:{value:1},
    incident0:{value:null},incident1:{value:null},angle0:{value:null},angle1:{value:null},
    occluding:stage.clearance.base}
  const material=new T.ShaderMaterial({uniforms,
    blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,depthWrite:false,
    vertexShader:`
      varying vec3 world;
      varying vec2 surface;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        surface=vec2(uv.x,1.-uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D incident0,incident1,angle0,angle1,bed,occluding;
      uniform float gap,corona;
      varying vec3 world;
      varying vec2 surface;
      vec3 layer(vec2 st,sampler2D intensity,sampler2D moment,vec3 view,float rough){
        vec4 incoming=texture2D(intensity,st);
        vec3 rgb=(exp2(incoming.rgb*9.06892)-1.)*(1./12.);
        vec4 mean=texture2D(moment,st);
        vec3 m=(mean.xyz*255.-128.*mean.w)*(1./126.);
        float len=clamp(length(m),0.,1.);
        vec3 dir=normalize(m+vec3(.0001,.00001,.0001));
        vec3 h=normalize(dir+view+vec3(.0,.007,.0));
        float spread=clamp(.016+.12*rough*rough+.44*(1.-len),.013,.43);
        float q=1.-max(.0,h.y)*max(.0,h.y)*(1.-spread);
        float ggx=spread/max(.00001,3.14159265*q*q);
        float G=4.*max(.145,dir.y)*max(.16,view.y);
        float blend=.086+.27*len*min(1.15,ggx/G);
        return rgb*blend;
      }
      void main(){
        vec3 view=normalize(cameraPosition-world);
        vec2 st=surface;
        vec3 dirt=texture2D(bed,world.xz*.0113+.5).rgb;
        float scratch=.48*texture2D(bed,world.xz*.036+.2).x+.52*dirt.g;
        float shade=textureLod(occluding,world.xz/408.+.5,.73).r;
        float r=.36+.61*(scratch-.37);
        vec3 a=layer(st,incident0,angle0,view,r);
        vec3 b=layer(st,incident1,angle1,view,r);
        vec3 glow=mix(a,b,gap)*corona;
        glow*=mix(.61,1.19,scratch)*(1.-.83*shade);
        glow*=1.-smoothstep(.44,.5,max(abs(st.x-.5),abs(st.y-.5)));
        gl_FragColor=vec4(glow/(1.+glow*.47),0.);
      }`
  })
  const plane=mesh(parent,new T.PlaneGeometry(span,span),material,0,.001,0)
  plane.rotation.x=-Math.PI*.5
  plane.renderOrder=117
  plane.castShadow=plane.receiveShadow=false
  return {
    update(t,h){
      let state=0
      for(const g of data.meta.glass)if(t>=g.breakAt-.00000025)state++
      plane.visible=state<states
      if(!plane.visible)return
      let lo=0
      while(lo<gaps.length-2&&gaps[lo+1]<h)lo++
      const first=state*gaps.length+lo
      if(layers[1].index===first||layers[0].index===first+1)layers.reverse()
      for(let i=0;i<2;i++){
        unpack(layers[i],first+i)
        uniforms['incident'+i].value=layers[i].rgb
        uniforms['angle'+i].value=layers[i].moment
      }
      uniforms.gap.value=clamp((h-gaps[lo])/(gaps[lo+1]-gaps[lo]))
    },
    dispose(){for(const l of layers){l.rgb.dispose();l.moment.dispose()}}
  }
}
