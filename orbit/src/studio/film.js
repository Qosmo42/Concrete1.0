import {T} from '../../../src/core.js'

// The orbit, tool, material and camera can all be edited at any instant.
// Begin an exposure only at rest. Every ray within it sees the exact same
// geometry, time and forces. No history is consulted during live motion.
export function stillFilm(lens){
  const {renderer:r,quad,camera,uniforms:u}=lens
  if(!r.extensions.has('EXT_color_buffer_float'))return
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,
    depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  const present=new T.Mesh(quad.geometry,new T.ShaderMaterial({
    uniforms:{negative:{value:target.texture},inverse:{value:1}},
    depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D negative;
      uniform float inverse;
      void main(){
        vec3 rgb=texelFetch(negative,ivec2(gl_FragCoord.xy),0).rgb*inverse;
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
        float grain=fract(52.98215*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(grain-.5)*.0112;
      }
    `
  }))
  present.frustumCulled=false
  const mat=quad.material
  mat.transparent=true
  mat.blending=T.NoBlending
  mat.blendEquation=T.AddEquation
  mat.blendSrc=T.OneFactor;mat.blendDst=T.OneFactor
  mat.uniforms.collecting={value:false}
  mat.fragmentShader='uniform bool collecting;\n'+mat.fragmentShader.replace(
    'gl_FragColor.rgb+=(a/', 'if(!collecting)gl_FragColor.rgb+=(a/')
  mat.needsUpdate=true
  // First nine are a symmetric 3x3 Latin hypercube, then fill in the
  // gaps. Keep each pair centred to avoid nudging the crosshair.
  const pairs=[[.335,.215],[-.222,.443],[.117,-.333],[.444,-.112],
    [.213,.062],[-.443,.317],[.024,.238],[.346,-.47],[.277,.401],
    [-.123,.156],[.448,.074],[-.249,-.27]]
  return lens.film={
    count:0,exposing:false,
    reset(reclaim=false){
      this.count=0
      if(reclaim)target.setSize(1,1)
    },
    expose(eye,draw){
      const i=this.count
      const [x,y]=i===0?[0,0]:pairs[(i-1)>>1]
      const sign=i%2?1:-1,p=eye.projectionMatrix
      const a=p.elements[8],b=p.elements[9]
      const invert=()=>eye.projectionMatrixInverse.copy(p).invert()
      p.elements[8]+=2*x*u.pixel.value.x*sign
      p.elements[9]+=2*y*u.pixel.value.y*sign
      invert()
      this.exposing=true;u.noisePhase.value=7.61*i
      try{draw()}
      finally{
        this.exposing=false;u.noisePhase.value=0
        p.elements[8]=a;p.elements[9]=b;invert()
      }
    },
    resolve(){
      const {width,height}=lens.buffer
      target.setSize(width,height)
      const auto=r.autoClear
      try{
        mat.blending=this.count===0?T.NoBlending:T.CustomBlending
        mat.uniforms.collecting.value=true
        r.autoClear=false
        r.setRenderTarget(target)
        r.render(quad,camera)
      }finally{
        r.autoClear=auto;mat.uniforms.collecting.value=false
        mat.blending=T.NoBlending
      }
      present.material.uniforms.inverse.value=1/(++this.count)
      r.setRenderTarget(null)
      r.render(present,camera)
    }
  }
}
