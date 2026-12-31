import * as T from 'three'
import { finishStudio } from './porcelain.mjs'
import { V, Y, PI, D, sin, cos, smooth } from '../math.mjs'

function softboxes(renderer) {
  const w = 512,
    h = 256,
    pixels = new Uint16Array(w * h * 4)
  const panels = [
    [-0.75, 0.72, 0.28, 0.45, 0.19, 6.7, 5.45, 4.1],
    [0.54, 0.92, 0.68, 0.36, 0.24, 3.85, 4.25, 4.6],
    [0.67, 0.02, -0.46, 0.13, 0.56, 3.04, 4.88, 6.53],
    [0.15, 0.04, 0.93, 0.042, 0.62, 1.18, 1.32, 1.48],
    [-0.88, 0.16, -0.39, 0.06, 0.75, 5.7, 3.77, 2.36],
    [-0.18, 0.78, -0.77, 0.6, 0.087, 3.82, 4.69, 5.72],
    [0.93, -0.18, 0.23, 0.08, 0.24, 1.7, 1.3, 0.86],
    [-0.35, -0.67, 0.32, 0.73, 0.29, 0.12, 0.115, 0.101],
    [0.83, 0.43, -0.19, 0.19, 0.025, 6.27, 6.52, 6.98],
  ].map(([x, y, z, a, b, r, g, bl]) => {
    const d = V(x, y, z).normalize(),
      u = V().crossVectors(d, Y).normalize(),
      v = V().crossVectors(u, d)
    return { d, u, v, a, b, r, g, bl }
  })
  const vec = V()
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * PI * 2,
        v = (y / h - 0.5) * PI
      vec.set(cos(u) * cos(v), sin(v), sin(u) * cos(v))
      let r = 0.025 + 0.085 * Math.max(0, vec.y),
        g = r * 1.16,
        b = r * 1.37
      for (const p of panels) {
        const facing = vec.dot(p.d)
        if (facing < 0.13) continue
        const e = Math.max(Math.abs(vec.dot(p.u) / p.a), Math.abs(vec.dot(p.v) / p.b)) / facing
        if (e > 1.32) continue
        const f = smooth(1.32, 0.86, e)
        r += p.r * f
        g += p.g * f
        b += p.bl * f
      }
      const k = (y * w + x) * 4
      pixels[k] = T.DataUtils.toHalfFloat(r)
      pixels[k + 1] = T.DataUtils.toHalfFloat(g)
      pixels[k + 2] = T.DataUtils.toHalfFloat(b)
      pixels[k + 3] = T.DataUtils.toHalfFloat(1)
    }
  const tex = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  const pm = new T.PMREMGenerator(renderer)
  const target = pm.fromEquirectangular(tex)
  tex.dispose()
  pm.dispose()
  return target
}
const vertex = `
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=vec4(position.xy,0.99999,1.);
  }`
const fragment = `
varying vec2 st;
uniform mat4 invVP;
uniform float guides;
uniform vec3 pelvis, leftFoot, rightFoot, leftToe, rightToe, contact;
uniform float style;
uniform vec3 stage;
float sq(float x){return x*x;}
float fall(vec2 p,vec2 r){p/=r;return exp(-dot(p,p));}
float noise(vec2 p){return fract(52.98212*fract(dot(p,vec2(.06711056,.00583715))));}
float footShade(vec2 p,vec3 ankle,vec3 toe){
  vec2 a=ankle.xz,b=toe.xz,d=b-a;
  float s=clamp(dot(p-a,d)/max(.00001,dot(d,d)),-.18,1.);
  float h=max(0.,mix(ankle.y,toe.y,s));
  vec2 r=p-a-d*s;
  return (.57*exp(-dot(r,r)/sq(.063+h*.45))+.27*exp(-dot(r,r)/sq(.137+h*.72)))*exp(-h*9.);
}
float ring(float d,float w){
  float s=max(.0007,fwidth(d));
  return 1.-smoothstep(w,w+s,abs(d));
}
void main(){
  vec2 pos=st*2.-1.;
  vec4 v=invVP*vec4(pos,.5,1.);
  vec3 ray=normalize(v.xyz/v.w-cameraPosition);
  vec2 p=cameraPosition.xz-cameraPosition.y*ray.xz/min(-.0001,ray.y);
  float base=1.-smoothstep(-.009,.0,ray.y);
  vec2 q=st-vec2(.5,.44);
  vec3 col=vec3(.057,.076,.097)+vec3(.077,.092,.103)*fall(q,vec2(.7,.69));
  col+=vec3(.049,.074,.087)*fall(q-vec2(.045,-.165),vec2(.44,.42));
  float floorMask=base*(1.-smoothstep(1.,8.,length(p)*.95));
  vec3 floorColor=vec3(.19,.22,.256);
  floorColor+=vec3(.157,.111,.07)*fall(p-vec2(-1.5,-.62),vec2(2.17,2.89));
  floorColor+=vec3(.061,.116,.151)*fall(p-vec2(1.51,-.56),vec2(2.5,2.3));
  floorColor+=vec3(.061,.074,.082)*fall(p,vec2(1.85,1.1));
  floorColor-=vec3(.092,.103,.119)*smoothstep(.33,2.78,p.y);
  col=mix(col,floorColor,floorMask);
  float r=length(p);
  float a=atan(p.y,p.x);
  if(guides>.001){
    float circle=ring(r-1.72,.0014)*.63+ring(r-1.75,.0007)*.32+ring(r-1.24,.001)*.36;
    float marks=ring(sin(60.*a)*r/60.,.002)*step(1.67,r)*step(r,1.72);
    marks+=ring(sin(6.*a)*r/6.,.002)*step(1.59,r)*step(r,1.73);
    col=mix(col,vec3(.89,.81,.65),.34*guides*min(1.,marks+circle)*floorMask);
  }
  vec2 b=p-pelvis.xz;
  float shade=.32*fall(b,vec2(.77,.42))*exp(-max(0.,pelvis.y-.84));
  shade+=.25*fall(b-vec2(.26,-.14),vec2(.65,.31))*exp(-max(0.,pelvis.y-.68));
  shade+=footShade(p,leftFoot,leftToe)+footShade(p,rightFoot,rightToe);
  shade+=.6*fall(p-contact.xz,vec2(.22,.18))*exp(-6.*max(0.,contact.y));
  col*=1.-.91*(1.-exp(-shade*1.42))*floorMask;
  col*=1.0-.288*dot(pos*vec2(.85,.91),pos*vec2(.85,.91));
  col+=.009*(noise(gl_FragCoord.xy)-.5);
  gl_FragColor=vec4(col,1.);
}`
function cyclorama() {
  const uniforms = { invVP: { value: new T.Matrix4() }, guides: { value: 0 } }
  for (const key of ['pelvis', 'leftFoot', 'rightFoot', 'leftToe', 'rightToe', 'contact'])
    uniforms[key] = { value: V(0, 10, 0) }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
  })
  const obj = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
  obj.renderOrder = -100
  obj.frustumCulled = false
  return { obj, uniforms }
}
export function studio(canvas, { preserve = false } = {}) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: preserve,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.926
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(21, 1, 0.025, 70)
  const env = softboxes(renderer)
  scene.environment = env.texture
  scene.environmentIntensity = 0.62
  const back = cyclorama(),
    post = finishStudio(renderer)
  scene.add(back.obj)
  const hemi = new T.HemisphereLight(0xc7daff, 0xb09d84, 0.435)
  scene.add(hemi)
  function sun(x, y, z, c, i) {
    const lamp = new T.DirectionalLight(c, i)
    lamp.position.set(x, y, z)
    scene.add(lamp)
    return lamp
  }
  const key = sun(-3.9, 7.4, 3.1, 0xffebd9, 2.43)
  key.castShadow = true
  const shadow = key.shadow
  shadow.mapSize.set(1536, 1536)
  Object.assign(shadow.camera, { left: -3.25, right: 3.25, top: 3.25, bottom: -3.25, near: 0.4, far: 16 })
  shadow.camera.updateProjectionMatrix()
  shadow.radius = 8.2
  shadow.bias = -0.00033
  shadow.normalBias = 0.012
  sun(3.1, 2.2, -4.3, 0xaedbff, 3.34)
  sun(3.2, 3.4, 2.2, 0xf4faff, 0.62)
  sun(-5, 1, -2.9, 0xffac59, 2.04)
  const floor = new T.Mesh(
    new T.PlaneGeometry(30, 30),
    new T.ShadowMaterial({ color: 0x04080e, opacity: 0.17, depthWrite: false }),
  )
  floor.receiveShadow = true
  floor.rotation.x = -PI / 2
  scene.add(floor)
  let current = null
  function select(rig) {
    if (current) scene.remove(current.model)
    current = rig
    if (current) scene.add(current.model)
  }
  function size(w, h) {
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function view({ target = [0, 1.12, 0], distance = 6.9, yaw = 15, pitch = 8, bank = 0, fov = 21 } = {}) {
    const center = V(...target),
      r = distance
    camera.position
      .set(r * sin(yaw * D) * cos(pitch * D), r * sin(pitch * D), r * cos(yaw * D) * cos(pitch * D))
      .add(center)
    camera.fov = fov
    camera.lookAt(center)
    camera.rotateZ(bank * D)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function draw(guides = 0) {
    const u = back.uniforms
    u.invVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    if (current) {
      const pt = (id, key, x = 0, y = 0, z = 0) =>
        u[id].value.set(x, y, z).applyMatrix4(current.joints[key].matrixWorld)
      pt('pelvis', 'pelvis')
      pt('leftFoot', 'foot_l', -0.027, -0.089)
      pt('rightFoot', 'foot_r', -0.027, -0.089)
      pt('leftToe', 'foot_l', 0.153, -0.089)
      pt('rightToe', 'foot_r', 0.153, -0.089)
      if (current.type === 'hammer') pt('contact', 'hammer', 0.865, -0.29)
      else if (current.type === 'greatsword') pt('contact', 'greatsword', 1.373)
      else if (current.type === 'spear') pt('contact', 'spear', 1.475)
      else u.contact.value.set(0, 10, 0)
    }
    u.guides.value = guides
    post.render(scene, camera)
  }
  function dispose() {
    select(null)
    floor.geometry.dispose()
    floor.material.dispose()
    back.obj.geometry.dispose()
    back.obj.material.dispose()
    env.dispose()
    shadow.dispose()
    post.dispose()
    renderer.dispose()
  }
  return { renderer, camera, scene, select, size, view, draw, back, floor, env, post, dispose }
}
