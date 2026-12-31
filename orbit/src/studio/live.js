import {T,random,smooth} from '../../../src/core.js'

// The operator's orbit and the idle movement are independent. Hold the
// latter at exactly its last position when the user touches the camera.
// The path and focus rack then coast in, with no return to a home pose.
export class Dolly{
  constructor(w){
    this.w=w
    this.clear()
  }
  clear(){
    this.age=0
    this.clock=0
    this.blocked=false
    this.yaw=0;this.tilt=0;this.breath=1
  }
  pin(held=false){
    this.blocked=held
    this.age=-3.22
  }
  step(live,dt,busy){
    if(!live?.run||this.blocked||this.w.motion!==2)return
    if(busy){this.age=Math.min(this.age,0);return}
    this.age+=dt
    if(this.age<=.12)return
    const {pose}=this.w
    // Slow the move when inspecting tiny details. An overhead camera
    // and a manually composed macro stay where they were put.
    const gain=(1.-smooth(1.063,2.61,pose.zoom))*(1.-smooth(.51,.85,Math.abs(pose.tilt)))
    const a=this.clock+=dt*smooth(.12,.89,this.age)*gain
    this.yaw=.263*Math.sin(.313*a)+.039*Math.sin(.151*a)
    this.tilt=.025*Math.sin(.46*a)+.013*Math.sin(.299*a)
    this.breath=1.+.011*Math.sin(.395*a)+.005*Math.sin(.157*a)
  }
}

// Tiny airborne lint crosses a narrow strip of work light. In world
// coordinates, so camera parallax, table, head and material occlusion
// are shared with the actual apparatus. Width grows outside the focal
// plane, conserving the light scattered by the grain.
function motes(stage){
  const g=new T.BufferGeometry(),n=370,rnd=random(92344)
  const xyz=new Float32Array(3*n),seed=new Float32Array(4*n)
  for(let j=0;j<n;j++){
    xyz.set([rnd(-213,213),rnd(0,230),rnd(-222,222)],3*j)
    seed.set([rnd(-3.14,3.14),rnd(.37,1.),rnd(.424,1.),rnd()**2.37],4*j)
  }
  g.setAttribute('position',new T.BufferAttribute(xyz,3))
  g.setAttribute('speck',new T.BufferAttribute(seed,4))
  const u={pass:{value:new T.Vector4()}}
  const mat=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthTest:true,
    depthWrite:false,uniforms:u,toneMapped:false,
    vertexShader:`
      attribute vec4 speck;
      uniform vec4 pass;
      varying float weight;
      void main(){
        float t=pass.x;
        float w=t*speck.y;
        vec3 p=position;
        p.x+=sin(w*.5+speck.x)*14.7 + 6.6*sin(.154*t+p.z*.014);
        p.z+=cos(w*.41+speck.x)*11.+7.2*sin(.114*t+p.y*.027);
        p.y=mod(p.y-w*7.5+4.*sin(.743*w+p.x*.026),230.);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float diameter=pass.z*speck.z/max(-eye.z,.1);
        float focus=abs(pass.y+eye.z);
        float blur=min(11.,focus*.029);
        float beam=(1.-smoothstep(17.,132.,abs(p.x+.43*p.z+.14*p.y)));
        float lit=.06+.94*beam*beam;
        float h=smoothstep(7.,39.,p.y)*(1.-smoothstep(192.,229.,p.y));
        float spin=.55+.45*sin(.47*t+speck.x+sin(.913*w));
        float radius=max(diameter,1.63)+blur;
        gl_PointSize=radius;
        weight=lit*h*(.038+.345*speck.w)*spin*min(1.,diameter*diameter/(radius*radius))*(1.+pass.w*.35);
      }
    `,
    fragmentShader:`
      varying float weight;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float f=1.-smoothstep(.035,.25,dot(d,d));
        gl_FragColor=vec4(.92,.891,.829,weight*f);
      }
    `
  })
  const o=new T.Points(g,mat)
  o.frustumCulled=false
  o.renderOrder=900;o.visible=false
  o.layers.set(3);stage.camera.layers.enable(3)
  stage.scene.add(o)
  return (live,w)=>{
    o.visible=!!live
    if(!live)return
    const px=1./stage.lens.uniforms.pixel.value.x
    u.pass.value.set(live.time,w.distance,px*w.distance*.478/w.span,live.heat)
  }
}
export function liveStudio(w){
  const update=motes(w.stage)
  const params=w.panels.map(p=>p.intensity)
  return live=>{
    const t=live?.time||0
    update(live,w)
    for(let i=0;i<w.panels.length;i++){
      const strength=live?.0057*Math.sin(3.91*t+3.16*i)+.0026*Math.sin(9.67*t+.591*i):0
      w.panels[i].intensity=params[i]*(1.+strength)
    }
  }
}
