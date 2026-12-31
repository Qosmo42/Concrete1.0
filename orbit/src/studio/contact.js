import {T} from '../../../src/core.js'

// In the die frame its shape is time-independent save for the traversing
// roll. Rasterise the actual underside once in this frame. In the bed frame
// repeat every tick including the specimen and loose chips. Average several
// exponentials of distance, so narrow gaps survive coarse angular footprints.
function moments(){
  const m=new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false})
  m.onBeforeCompile=s=>{
    s.fragmentShader=`
      void main(){
        float height=max(0.,gl_FragCoord.z*299.9-.9);
        gl_FragColor=vec4(exp(-height*vec3(.465,.093,.021)),1.);
      }`
  }
  m.customProgramCacheKey=()=> 'tool-clearance-moments'
  return m
}
const configure=target=>{
  target.texture.generateMipmaps=true
  target.texture.minFilter=T.LinearMipmapLinearFilter
  target.texture.magFilter=T.LinearFilter
  return target
}
export function contactMaps(stage){
  const {r,rig,scene,optics}=stage
  const {head,piece,structure}=rig
  optics.flat.dispose()
  optics.flat=moments()
  optics.depth.setSize(1024,1024)
  configure(optics.depth)
  const atlas=configure(new T.WebGLRenderTarget(1024,1024))
  const camera=optics.contact.clone()
  let active=null,lastX=Infinity
  const pad={value:atlas.texture},base={value:optics.depth.texture}
  const render=(subject,shape)=>{
    if(!head.visible)return
    if(subject===active&&lastX===shape.x)return
    const target=r.getRenderTarget(),update=r.shadowMap.needsUpdate
    const material=scene.overrideMaterial,sky=scene.background
    const a=piece.visible,b=structure.visible
    try{
      r.shadowMap.needsUpdate=false
      scene.background=null;piece.visible=structure.visible=false
      scene.overrideMaterial=optics.flat
      camera.position.y=head.position.y-1
      camera.updateMatrixWorld()
      r.setRenderTarget(atlas);r.render(scene,camera)
      lastX=shape.x;active=subject
    }finally{
      r.setRenderTarget(target)
      r.shadowMap.needsUpdate=update
      scene.overrideMaterial=material;scene.background=sky
      piece.visible=a;structure.visible=b
    }
  }
  return {pad,base,render}
}
export const contactLight=`
  vec3 bottom(vec2 uv,float lod){
    vec2 d=exp2(lod)*(.313/1024.)*vec2(1.,1.);
    return .25*(textureLod(steelShadow,uv+d,lod).rgb+textureLod(steelShadow,uv-d,lod).rgb+
      textureLod(steelShadow,uv+vec2(d.x,-d.y),lod).rgb+textureLod(steelShadow,uv+vec2(-d.x,d.y),lod).rgb);
  }
  float shelter(vec3 worldPosition,vec3 n){
    if(punch.y>8192.)return .0;
    vec2 p=worldPosition.xz;
    float clearance=punch.y-worldPosition.y;
    if(clearance>193.||max(abs(p.x),abs(p.y))>201.)return .0;
    float gap=max(0.,clearance);
    vec2 shift=n.xz*(1.0/408.);
    vec2 uv=vec2(.5)+p/408.;
    float a=textureLod(steelShadow,uv+shift*(.73+min(3.,gap*.32)),1.96).r;
    float b=bottom(uv+shift*(4.1+min(9.,gap*.22)),4.33).g;
    float c=bottom(uv+shift*(16.+min(8.,gap*.14)),6.59).b;
    vec3 delta=clamp(vec3(a,b,c)*exp(-max(vec3(clearance),vec3(-8.,-19.,-31.))*vec3(.465,.093,.021)),.0,1.);
    float visible=dot(delta,vec3(.231,.282,.487));
    return visible;
  }
`
export const contactTable=`
  vec3 bandShadow(vec2 uv,float lod){
    vec2 d=exp2(lod)*(.32/1024.)*vec2(1.,1.);
    return .25*(textureLod(shadowInk,uv+d,lod).rgb+textureLod(shadowInk,uv-d,lod).rgb+
      textureLod(shadowInk,uv+vec2(d.x,-d.y),lod).rgb+textureLod(shadowInk,uv+vec2(-d.x,d.y),lod).rgb);
  }
  float footprint(vec2 positionMM){
    vec2 uv=.5+positionMM/408.;
    float a=textureLod(shadowInk,uv,.66).r;
    float b=bandShadow(uv,2.35).r;
    float c=bandShadow(uv,4.66).g;
    float d=bandShadow(uv,6.55).b;
    float e=bandShadow(uv+vec2(-.019,.016),6.88).b;
    return .31*a+.184*b+.255*c+.176*d+.207*e;
  }
`

// Uniform-area disk approximation of the large workshop key. A blocker
// estimate determines the penumbra in shadow-camera units. Its reach is
// explicitly bounded so the reflected room remains a separate light source.
export const softKey=`
float areaShade(){
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec3 tc=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
    float outside=max(abs(tc.x-.5),abs(tc.y-.5));
    float mask=1.-smoothstep(.407,.496,outside);
    if(mask<.001)return .0;
    mat2 golden=mat2(-.7373689,.6754903,-.6754903,-.7373689);
    vec2 v=vec2(.871,.491);
    float span=.0,total=.0;
    for(int i=0;i<13;i++){
      float radius=.00071+.039*float(i*i)/169.;
      vec2 q=tc.xy+v*radius;
      float depth=unpackRGBAToDepth(texture2D(directionalShadowMap[0],q));
      float lengthMM=(tc.z-depth)*1214.;
      float valid=smoothstep(.04,1.44,lengthMM);
      span+=valid*min(183.,lengthMM);total+=valid;
      v=golden*v;
    }
    float reach=(.83+.174*span/max(1.,total))/382.;
    float amount=.0;
    for(int i=0;i<29;i++){
      float t=(float(i)+.3)/29.;
      vec2 q=tc.xy+v*reach*sqrt(t);
      float depth=unpackRGBAToDepth(texture2D(directionalShadowMap[0],q));
      amount+=smoothstep(.031,.89,(tc.z-depth)*1214.)*(1.-t*.48);
      v=golden*v;
    }
    return mask*clamp(amount/22.13,0.,1.);
  #else
    return .0;
  #endif
}
`
