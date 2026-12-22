function landscapeLight(T,world,camera,renderer,Reflector) {
 const sun=new T.DirectionalLight(0xfff1d6,2.34), air=new T.HemisphereLight(0xe1efff,0xe1d4bc,1.76);
 world.add(sun,sun.target,air);
 const sw=globalThis.innerWidth;
 sun.castShadow=true;sun.shadow.mapSize.setScalar(Math.min(sw<800?2048:4096,renderer.capabilities.maxTextureSize));
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.shadowMap.autoUpdate=false;
 renderer.shadowMap.needsUpdate=true;
 const skyUniforms={
  top:{value:new T.Color(0x659fd8)},low:{value:new T.Color(0xe1e8e7)},direction:{value:new T.Vector3()},
  corona:{value:new T.Color(0xffffea)},weather:{value:.43}
 };
 const sky=new T.Mesh(new T.SphereGeometry(13000,36,22),new T.ShaderMaterial({
  side:T.BackSide,depthTest:true,depthWrite:false,fog:false,uniforms:skyUniforms,
  vertexShader:`
  varying vec3 dir;
  void main(){
   dir=position;
   vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
   gl_Position=p.xyww;
  }`,
  fragmentShader:`
  varying vec3 dir;
  uniform vec3 top,low,direction,corona;
  uniform float weather;
  float rand(vec2 p) {
   vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
   a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
  }
  float n(vec2 t){vec2 b=floor(t);vec2 u=fract(t);u=u*u*(3.-2.*u);
   return mix(mix(rand(b),rand(b+vec2(1.,0.)),u.x),mix(rand(b+vec2(0.,1.)),rand(b+1.),u.x),u.y);}
  void main(){
   vec3 v=normalize(dir);
   float y=max(v.y,0.);
   float p=max(0.,dot(v,normalize(direction)));
   vec3 col=mix(low,top,smoothstep(-.13,.88,pow(y,.64)));
   if(y>.014){
    vec2 uv=v.xz/(y+.115)*vec2(1.46,2.04);
    float c=.48*n(uv)+.24*n(uv*2.39+.15)+.16*n(uv*5.73)+.08*n(uv*11.1)+.04*n(uv*24.8);
    col=mix(col,mix(low,vec3(1.),.66),smoothstep(.50,.73,c)*weather*smoothstep(.014,.18,y));
   }
   col+=corona*(.34*pow(p,12.)+.48*pow(p,170.)+smoothstep(.99982,.99992,p)*1.66);
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 }));
 sky.renderOrder=9999;sky.frustumCulled=false;world.add(sky);
 const fog=new T.FogExp2(0xe0e9e9,.00039);
 const water=new Reflector(new T.PlaneGeometry(79.4,105.69),{textureWidth:768,textureHeight:512,multisample:0,clipBias:.00012,color:0x558f84});
 water.rotation.x=-Math.PI/2;water.position.set(-1.934,.622,170.196);
 water.material.vertexShader=water.material.vertexShader.replace('varying vec4 vUv;','varying vec4 vUv; varying vec3 vSurf;').replace('vUv = textureMatrix','vSurf=(modelMatrix*vec4(position,1.)).xyz; vUv = textureMatrix');
 water.material.fragmentShader=`
  varying vec4 vUv;
  varying vec3 vSurf;
  uniform vec3 color;
  uniform sampler2D tDiffuse;
  void main(){
   vec2 q=vSurf.xz;
   float h=sin(q.x*.76+q.y*6.5+sin(q.y*7.11))*sin(q.y*3.+q.x*1.44);
   float w=sin(q.y*18.9-q.x*.72+sin(q.x+q.y*.71)*6.67);
   vec2 uv=vUv.xy/vUv.w+.0016*vec2(w,h+w*.55);
   vec3 r=texture2D(tDiffuse,clamp(uv,.001,.999)).rgb;
   float f=pow(1.-clamp(normalize(cameraPosition-vSurf).y,0.,1.),3.);
   vec3 reflectance=mix(color*.90,r,clamp(.19+.54*f,.14,.8));
   gl_FragColor=vec4(reflectance+vec3(.012,.018,.017)*(w+h),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`;
 // Reuse a reflection when the view is stationary, even while the characters animate.
 const reflectOnce=water.onBeforeRender.bind(water);
 const prevView=new T.Matrix4(),prevProj=new T.Matrix4();
 let stamp='',timekey=0;
 water.onBeforeRender=(...args)=>{
  const cam=args[2],k=timekey+'|'+$('green').checked+'|'+$('shadows').checked;
  if(prevView.equals(cam.matrixWorld)&&prevProj.equals(cam.projectionMatrix)&&stamp===k)return;
  prevView.copy(cam.matrixWorld);prevProj.copy(cam.projectionMatrix);stamp=k;reflectOnce(...args);
 };
 world.add(water);water.visible=false;
 let lastLightCenter=new T.Vector3(1e6,1e6,1e6),lastR=-1,dir=new T.Vector3();
 function setHour(v){
  timekey++;
  const [light,ground,upper,hue,lower,d,c,i,cloud]=({
   day:[0xfff2dc,0xffeedc,0xe1f0ff,0x5693cd,0xe0e7e5,[-.60,.94,.54],2.48,1.73,.60],
   dawn:[0xffe3bc,0xf3d0a7,0xc8daf6,0x79ade0,0xfaedda,[1,.578,.27],2.41,1.74,.7],
   sunset:[0xffcb91,0xe3b88e,0xd3e1f7,0x7695c1,0xffdcb2,[-1,.342,.415],2.61,1.56,.66]
  })[v];
  dir.set(...d).normalize();skyUniforms.top.value.set(hue);skyUniforms.low.value.set(lower);skyUniforms.corona.value.set(light);
  skyUniforms.direction.value.copy(dir);skyUniforms.weather.value=cloud;
  sun.color.set(light);sun.intensity=c;air.groundColor.set(ground);air.color.set(upper);air.intensity=i;fog.color.set(lower);
  lastR=-1;renderer.shadowMap.needsUpdate=true;
 }
 setHour('day');
 function update(walk,target,quality,withShadows,withWater) {
  let dst=camera.position.distanceTo(target),atGround=walk||camera.position.y<75||camera.position.y<390&&camera.getWorldDirection(new T.Vector3()).y>-.49;
  sky.visible=atGround;sky.position.copy(camera.position);world.background=atGround?null:skyUniforms.low.value;
  world.fog=atGround?fog:null;fog.density=walk?.000292:.000248;
  const eyetoWater=camera.position.distanceTo(water.position);
  water.visible=withWater&&quality!=='low'&&eyetoWater<(walk?190:410)&&camera.position.y>1;
  const radius=walk?155:dst<345?303:dst<620?556:872;
  let aim=radius>650?new T.Vector3(0,0,0):target.clone();
  if(walk)aim.copy(camera.position);
  aim.y=0;
  const shift=lastLightCenter.distanceTo(aim)>radius*.29;
  if(radius!==lastR||shift){
   if(walk)aim.add(camera.getWorldDirection(new T.Vector3()).setY(0).multiplyScalar(27));
   sun.target.position.copy(aim);sun.position.copy(aim).addScaledVector(dir,1450);
   const C=sun.shadow.camera;
   Object.assign(C,{left:-radius,right:radius,top:radius,bottom:-radius,near:240,far:2700});
   C.updateProjectionMatrix();
   sun.shadow.bias=-.00000039*radius;sun.shadow.normalBias=.024;
   if($('sun').value==='sunset')sun.shadow.bias*=2.45;
   lastLightCenter.copy(aim);lastR=radius;renderer.shadowMap.needsUpdate=true;
  }
  if(renShadow()!==withShadows){renderer.shadowMap.enabled=withShadows;renderer.shadowMap.needsUpdate=true}
  return atGround;
 }
 function renShadow(){return renderer.shadowMap.enabled}
 return {setHour,update,sky,water,sun};
}
