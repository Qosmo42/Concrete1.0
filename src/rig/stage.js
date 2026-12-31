import {T,v3,PI,cos,sin,clamp,lerp,smooth,clearGroup} from '../core.js';
import {resources,illumination,TableOptics} from './light.js';
import {Lens} from './lens.js';
import {Machine} from './machine.js';

export class Stage{
  static async create(canvas){
    const r=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false,stencil:false});
    r.shadowMap.enabled=true;
    r.shadowMap.type=T.PCFShadowMap;
    r.info.autoReset=false;
    const maps=await resources();
    return new Stage(r,maps);
  }
  constructor(renderer,maps) {
    this.r=renderer;this.maps=maps;
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(28,1,15,8800);
    this.light=illumination(this.scene,maps);
    this.optics=new TableOptics();
    this.rig=new Machine(this.scene,maps,this.optics);
    this.lens=new Lens(renderer);
    this.aim=v3();
    this.quality=1;
    this.resize();
    this.setFraming(156,204);
    this.preset(0,true);
    this.motion=1;
  }
  setFraming(h,width,base=0){
    this.height=h;this.width=width;this.base=base;
    this.auxiliary=[];this.trimFrame=null;
    this.followWorkpiece=null;this.reveal=null;this.lockedBlend=null;this.minExtent=242;this.mainView=null;this.highView=null;this.aimX=this.aimZ=0;
  }
  preset(i=0,snap=false){
    if(i>=4+this.auxiliary.length)i=0;
    this.camIndex=i;
    this.lockedBlend=null;
    const [yaw,pitch,zoom]=this.auxiliary[i-4]?.view||[this.mainView||[.055,.149,.94],[-.48,.396,1.27],this.highView||[.78,.89,.99],[0,.117,.64]][i];
    this.goal={yaw,pitch,zoom};
    if(snap)this.view={...this.goal};
  }
  resize(width=innerWidth,height=innerHeight,pixelRatio=null){
    const r=this.r, q=this.quality,ratio=pixelRatio??Math.min(devicePixelRatio||1,[1.1,1.75,2.4][q],Math.sqrt([1470000,3100000,6400000][q]/(width*height)));
    this.w=width;this.h=height;
    this.camera.aspect=width/height;
    this.camera.updateProjectionMatrix();
    const w=Math.floor(width*ratio),h=Math.floor(height*ratio);
    r.setSize(w,h,false);
    this.lens.setup(w,h,[0,2,4][q]);
    this.lens.uniforms.occlusion.value=[.0,.9,1.18][q];
    this.lens.uniforms.aperture.value=[5.,9.,11.][q];
    this.optics.mirror.setSize(Math.floor(w*.47),Math.floor(h*.47));
    r.shadowMap.enabled=true;
  }
  move(dx,dy){
    this.lockedBlend=this.blend||0;
    this.goal.yaw=clamp(this.goal.yaw-4.2*dx/this.w,-PI,PI);
    this.goal.pitch=clamp(this.goal.pitch+2.25*dy/this.h,.053,1.46);
  }
  zoom(amount){
    this.goal.zoom=clamp(this.goal.zoom*Math.exp(amount),.57,2.36);
  }
  approach(dt){
    let changed=false;
    for(const k of ['zoom','pitch','yaw']){
      if(Math.abs(this.view[k]-this.goal[k])>1e-4){
        this.view[k]=lerp(this.view[k],this.goal[k],1-Math.exp(-dt*16));
        changed=true;
      }else this.view[k]=this.goal[k];
    }
    return changed;
  }
  render(frame={gap:188,h:156},shake=0,opts={}) {
    const {r,camera,scene,rig,optics,lens}=this;
    const {yaw}=this.view,dir=this.reveal;
    const blend=this.blend=(!dir||this.camIndex!==0)?0:this.lockedBlend??(smooth(.11,1.12,frame.returnTime||0)*smooth(.45,.98,frame.maxD/dir.depth));
    const pitch=clamp(this.view.pitch+blend*((dir?.pitch||.149)-(this.mainView?.[1]||.149)),.05,1.50);
    const trim=this.trimFrame?.(this,frame,blend);
    const zoom=this.view.zoom*lerp(1,dir?.zoom||1,blend)*(trim?.scale??1);
    const aspect=this.w/this.h;
    const extent=Math.max(this.minExtent,this.height*(this.height<145?2.06:2.27)+this.base*.64,this.width*1.52,this.width*(aspect<.97?1.44:1.54)/aspect);
    const dist=extent/(2*Math.tan(camera.fov*PI/360)*zoom);
    const lift=aspect<.83?.075:-.002;
    const focus=this.height*.5+this.base;
    const follow=clamp((this.height+this.base-frame.gap)*.31,0,focus*.57);
    const jitter=shake*this.motion;
    const center=this.followWorkpiece?.(frame)??Math.max(12,focus-follow);
    this.aim.set(this.aimX,lerp(center,dir?.height||focus,blend)-extent*lift/zoom+jitter,this.aimZ);
    if(trim){
      const u=trim.up*extent/zoom;
      this.aim.x+=sin(pitch)*sin(yaw)*u;
      this.aim.y-=cos(pitch)*u;
      this.aim.z+=sin(pitch)*cos(yaw)*u;
    }
    camera.position.set(cos(pitch)*sin(yaw)*dist,sin(pitch)*dist,cos(pitch)*cos(yaw)*dist).add(this.aim);
    camera.lookAt(this.aim);camera.updateMatrixWorld();
    rig.head.position.y=frame.gap;
    rig.gauge(frame.indicator??0,frame.register??0);
    r.info.reset();
    const fullTool=rig.head.visible;
    if(this.auxiliary[this.camIndex-4]?.hideHead)rig.head.visible=false;
    try{
      optics.render(r,scene,camera,this.aim,rig,this.quality!==0);
      lens.draw(scene,camera,dist);
    }finally{rig.head.visible=fullTool}
  }
  prime(frame){
    // Compile, bind skeleton textures and upload the hidden fracture surfaces
    // before playback. The following normal render replaces this frame in the
    // same task, while the specimen is still loading.
    const hidden=[];
    for(const group of [this.rig.piece,this.rig.head])group.traverse(node=>{
      if(!node.visible){hidden.push(node);node.visible=true}
    });
    try{this.render(frame)}
    finally{for(const node of hidden)node.visible=false}
  }
  disposeSample(){
    const {head,piece,shared}=this.rig;
    for(const parent of [head,piece]){
      for(const child of [...parent.children])clearGroup(child,shared);
      parent.position.setScalar(0);parent.rotation.set(0,0,0);
    }
  }
}
