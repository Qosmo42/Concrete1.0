import {T, v3, clamp, lerp, smooth, TAU, PI, sin, cos} from '../core.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import assets from '../../orbit/src/environment.js';
export function bytes(name) {
  const raw=atob(assets[name]),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
export async function resources(){
  const maps={};
  await Promise.all(Object.keys(assets).filter(n=>!['shop','samples','font','icons','contactSheet'].includes(n)).map(async name=>{
    const image=new Image();
    image.src='data:image/webp;base64,'+assets[name];
    await image.decode();
    const t=new T.Texture(image);
    t.colorSpace=name.endsWith('P')||name.endsWith('Normal')?T.NoColorSpace:T.SRGBColorSpace;
    t.anisotropy=8;t.wrapS=t.wrapT=T.RepeatWrapping;
    t.needsUpdate=true;
    maps[name]=t;
  }));
  const hdr=new HDRLoader().parse(bytes('shop').buffer);
  const t=new T.DataTexture(hdr.data,hdr.width,hdr.height,T.RGBAFormat,hdr.type);
  t.colorSpace=T.LinearSRGBColorSpace;
  t.flipY=true;
  t.mapping=T.EquirectangularReflectionMapping;
  t.magFilter=t.minFilter=T.LinearFilter;
  t.needsUpdate=true;
  maps.shop=t;
  return maps;
}

export function illumination(scene,maps){
  const env=maps.shop;
  scene.environment=scene.background=env;
  scene.backgroundBlurriness=.02;
  scene.backgroundRotation.y=3.82;
  scene.backgroundIntensity=.24;
  scene.environmentRotation.y=.63;
  scene.environmentIntensity=.60;
  const source=(rgb,power,pos,target,shadow=false)=>{
    const l=new T.DirectionalLight(rgb,power);
    l.position.set(...pos);
    l.target.position.set(...target);scene.add(l,l.target);
    if(shadow){
      l.castShadow=true;
      l.shadow.mapSize.set(2048,2048);
      const c=l.shadow.camera;
      c.left=c.bottom=-288;c.right=c.top=288;
      c.near=36;c.far=1250;
      c.updateProjectionMatrix();
      l.shadow.normalBias=.35;l.shadow.bias=-.00022;
      l.shadow.radius=4.2;
    }
    return l;
  };
  const key=source(0xfff2dd,2.68,[-380,460,390],[0,48,0],true);
  const edge=source(0xbadaff,1.6,[310,330,-406],[0,97,0],false);
  const fill=source(0xffebda,.34,[300,154,350],[0,78,0]);
  const ambient=new T.HemisphereLight(0xd7e9ff,0x8a715a,.14);
  scene.add(ambient);
  return {key,edge,fill,ambient};
}

// The workpiece is rendered into a ground-facing depth buffer and a reflected
// camera. Both are sampled in the physical steel shader, in table coordinates.
export class TableOptics {
  constructor(){
    this.depth=new T.WebGLRenderTarget(512,512,{depthTexture:new T.DepthTexture(512,512,T.UnsignedIntType)});
    this.contact=new T.OrthographicCamera(-204,204,204,-204,.1,300);
    this.contact.position.set(0,-1,0);this.contact.up.set(0,0,1);this.contact.lookAt(0,0,0);
    this.flat=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
    this.reflected=new T.PerspectiveCamera();
    this.mirror=new T.WebGLRenderTarget(768,512,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
    this.projection=new T.Matrix4();
    this.controls={
      groundDepth:{value:this.depth.depthTexture},
      specLens:{value:this.projection},
      reflected:{value:this.mirror.texture},
      mirrorAmount:{value:.52}
    };
  }
  shade(mat){
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,this.controls);
      s.vertexShader='varying vec3 bedCoord;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n bedCoord=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader=`
        varying vec3 bedCoord;
        uniform sampler2D groundDepth;
        uniform sampler2D reflected;
        uniform mat4 specLens;
        uniform float mirrorAmount;
        float shadowHeight(vec2 p){
          return max(0.,texture2D(groundDepth,.5+p/408.).x*299.9-.9);
        }
      `+s.fragmentShader.replace('#include <opaque_fragment>',`
        float blocking=0.;
        vec2 plane=bedCoord.xz;
        float centerH=shadowHeight(plane);
        for(int i=0;i<17;i++){
          float t=float(i)+.5;
          float radius=.155*t*t;
          vec2 delta=vec2(cos(t*2.39996),sin(t*2.39996))*radius;
          float ht=shadowHeight(plane+delta);
          blocking+=exp(-.027*ht)/17.;
        }
        vec4 ray=specLens*vec4(bedCoord,1.);
        vec2 tex=.5+.5*ray.xy/ray.w;
        float fres=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float blur=clamp(roughnessFactor*6.5+min(1.,centerH*.025)*1.22-1.15,.4,5.);
        vec3 ref=textureLod(reflected,tex,blur).rgb;
        float coat=mirrorAmount*clamp(.74+fres*.41-roughnessFactor*.54,0.,1.);
        outgoingLight=mix(outgoingLight*.69,ref*(.65+diffuseColor.rgb)*vec3(.83,.94,1.),coat);
        outgoingLight*=max(.019,1.-.84*blocking-.42*exp(-centerH*.16));
        #include <opaque_fragment>
      `);
    };
    mat.customProgramCacheKey=()=> 'specimen-contact-v1';
    return mat;
  }
  render(renderer,scene,camera,aim,rig,reflect=true) {
    const shadows=renderer.shadowMap.autoUpdate,oldBackground=scene.background;
    renderer.shadowMap.autoUpdate=false;
    rig.structure.visible=false;
    scene.background=null;
    scene.overrideMaterial=this.flat;
    renderer.setRenderTarget(this.depth);
    renderer.render(scene,this.contact);
    scene.overrideMaterial=null;
    scene.background=oldBackground;
    this.controls.mirrorAmount.value=reflect?.83:0;
    if(reflect) {
      const rc=this.reflected;
      rc.position.copy(camera.position);rc.position.y*=-1;
      rc.up.set(0,-1,0);
      rc.lookAt(aim.x,-aim.y,aim.z);
      rc.projectionMatrix.copy(camera.projectionMatrix);
      rc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      rc.updateMatrixWorld();
      this.projection.multiplyMatrices(rc.projectionMatrix,rc.matrixWorldInverse);
      renderer.setRenderTarget(this.mirror);renderer.render(scene,rc);
    }
    rig.structure.visible=true;
    renderer.shadowMap.autoUpdate=shadows;
  }
}
