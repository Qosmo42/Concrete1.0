import * as T from 'three'
import { random, noiseGLSL } from './noise.mjs'

function cards(root, instances, uniforms, vert, frag, blending = T.AdditiveBlending) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3),
  )
  g.setIndex([0, 1, 2, 1, 3, 2])
  g.setAttribute(
    'base',
    new T.InstancedBufferAttribute(Float32Array.from(instances.flatMap((a) => a.slice(0, 3))), 3),
  )
  g.setAttribute(
    'vars',
    new T.InstancedBufferAttribute(Float32Array.from(instances.flatMap((a) => a.slice(3))), 4),
  )
  g.instanceCount = instances.length
  const common = `
    varying vec2 st;
    varying vec4 data;
    uniform float clock;
  `
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader:
      common +
      `
    attribute vec3 base;
    attribute vec4 vars;
    void main(){
      st=position.xy;
      data=vars;
      ` +
      vert +
      `
    }`,
    fragmentShader: common + noiseGLSL + frag,
    depthWrite: false,
    transparent: true,
    blending,
  })
  const mesh = new T.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  root.add(mesh)
}

export function embers(root, lights, uniforms) {
  const r = random(841)
  cards(
    root,
    lights.map((a) => [...a, r()]),
    uniforms,
    `
    float u=clock*6.2831853+vars.w*30.;
    vec4 p=modelViewMatrix*vec4(base,1.);
    p.xy+=st*vars.xy*vec2(1.,.88+.1*sin(u*1.75)+.14*sin(u*.75));
    p.x+=.11*vars.x*st.y*st.y*sin(u*1.5+st.y*4.);
    gl_Position=projectionMatrix*p;`,
    `
    void main(){
      float t=clock*.5+data.w*17.;
      vec2 uv=st;
      float height=uv.y;
      float f=fb(uv*vec2(.31,.37)+vec2(data.w*13.,-t));
      float detail=fgrain(uv*vec2(.18,.32)-vec2(.02,t*.75));
      float wander=fb(vec2(.37*uv.y+data.w*144.,-t*.5));
      uv.x+=(wander-.46)*(.03+.49*height)*(1.-data.z*.76);
      uv.x+=(f-.37)*(.1+.26*height)*(1.-.8*data.z);
      float shape=length(vec2(uv.x*(2.28+height*2.4),(uv.y-.176)*1.36));
      float tendril=(f*.76+.34*detail-.494)*(.69+height*.52)*(1.-.78*data.z);
      float core=clamp(1.-shape+tendril,0.,1.);
      float heat=(1.-smoothstep(.62,1.,height))*smoothstep(.0,.052,height)*core;
      vec3 c=vec3(1.08,.087,.007)*heat+vec3(2.73,.629,.029)*pow(heat,2.)+vec3(5.,3.47,.46)*pow(heat,5.);
      c*=1.+data.z*1.81;
      gl_FragColor=vec4(c,1.);
    }`,
  )
  const sparks = []
  for (let i = 0; i < 480; i++) {
    const p = lights[Math.floor(r() * lights.length)]
    const high = i < 267
    const q = high
      ? [(r() - 0.5) * 9, r() * 2.54, (r() - 0.67) * 6]
      : [p[0] + 0.29 * (r() - 0.5), p[1], p[2] + 0.29 * (r() - 0.5)]
    sparks.push([...q, 0.003 + 0.016 * r() ** 3, high ? 0.22 : 1, r(), r()])
  }
  cards(
    root,
    sparks,
    uniforms,
    `
    float t=clock*.25*(1.+floor(vars.w*3.))+vars.z;
    float life=fract(t);
    vec3 p=base+vec3(.149*sin(12.566*t),life*(.38+vars.w),.157*cos(6.283*t));
    vec4 v=modelViewMatrix*vec4(p,1.);
    v.xy+=(st-vec2(0.,.5))*vec2(1.,1.53)*vars.x;
    data.z=sin(3.14159*life);
    gl_Position=projectionMatrix*v;`,
    `
    void main(){
      float v=1.-smoothstep(.0,.5,length(st-vec2(0.,.5)));
      vec3 c=mix(vec3(.72,.71,.53),vec3(2.61,.719,.07),data.y);
      gl_FragColor=vec4(c*data.z*v*data.y*1.42,1.);
    }`,
  )

  const fog = []
  for (let i = 0; i < 41; i++) {
    fog.push([
      (r() - 0.5) * 9.1,
      r() * 0.43 - 0.33,
      r() * 3.3 - 5.39,
      2.47 + r() * 4,
      0.7 + r() * 1.31,
      r(),
      r(),
    ])
  }
  cards(
    root,
    fog,
    uniforms,
    `
    vec3 p=base+vec3(.57*sin(clock*1.570796+vars.z*17.),0.,0.);
    vec4 v=modelViewMatrix*vec4(p,1.);
    v.xy+=st*vars.xy;
    gl_Position=projectionMatrix*v;`,
    `
    void main(){
      vec2 uv=st-vec2(0.,.38);
      float d=1.-smoothstep(.035,.52,length(uv));
      float g=fb(uv*vec2(.35,.21)+data.z*21.+vec2(-clock*.25,0.));
      vec3 c=mix(vec3(.023,.033,.059),vec3(.047,.05,.055),data.w);
      gl_FragColor=vec4(c*d*g*g,1.);
    }`,
  )
}
