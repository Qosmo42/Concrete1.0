import * as THREE from 'three';
import { liudongRainClip } from '../../map/landmarks/liudong/LiudongPlan.js';

export const SNOW_TIERS = Object.freeze({
  mobile: { flakes: 800, range: 32, lamps: 2 },
  balanced: { flakes: 1800, range: 55, lamps: 4 },
  high: { flakes: 3200, range: 80, lamps: 6 },
});
const MAX = SNOW_TIERS.high.flakes;
const ROOMS = 6,
  CARS = 6;
const vectors = (n) => Array.from({ length: n }, () => new THREE.Vector4());

const vertex = /* glsl */ `
  attribute vec4 aSeed;
  attribute vec3 aStyle;
  uniform vec4 uLzBounds;
  uniform sampler2D uLzShelter;
  uniform vec4 uSnowAir; // simulation time, intensity, night, range
  uniform vec4 uSnowFlow; // integrated drift.xz, instantaneous velocity.xz
  uniform vec4 uSnowLamps[6], uSnowTints[6];
  uniform vec4 uRoomLo[6], uRoomHi[6];
  uniform vec4 uCabin[6], uCabinAxis[6];
  uniform int uLampCount, uRoomCount, uCabinCount;
  uniform float uSnowPhase;
  varying vec4 vFlake;
  varying vec3 vColor;
  void main(){
    float time = uSnowAir.x;
    float density = uSnowAir.y;
    float night = uSnowAir.z;
    float band = aSeed.w;
    // Power-of-two volumes line up with the wrapped wind integral. Frequencies repeat
    // exactly after 4096 s so neither an hour-long session nor joining late shifts a layer.
    float span = band < 0.5 ? 16. : (band < 1.5 ? mix(32.,64.,step(.59,aStyle.y)) : 128.);
    vec3 box = vec3(span, min(span,32.), span);
    float phase = aStyle.y*6.2831853 + uSnowPhase;
    float spin = phase + time*(6.2831853/4096.) * 2.*floor(130.+aStyle.x*435.);
    float fall = floor(116.+aStyle.z*145.)*(1./128.);
    vec2 sweep = vec2(sin(spin), cos(spin*.5+phase))*(.13+.28*aStyle.z);
    vec3 offset = vec3(uSnowFlow.x+sweep.x, -time*fall, uSnowFlow.y+sweep.y);
    vec3 rel = mod(aSeed.xyz*box+offset-cameraPosition+box*.5,box)-box*.5;
    vec3 worldCenter = cameraPosition+rel;
    float d = length(rel);
    vec3 e = abs(rel)*2./box;
    float edge = max(max(e.x,e.z),e.y);
    float vis = smoothstep(.88,1.7,d)*(1.-smoothstep(.85,1.,edge))*
       (1.-smoothstep(uSnowAir.w*.68,uSnowAir.w,d));
    vec2 uv = (worldCenter.xz-uLzBounds.xy)*uLzBounds.z;
    vis *= smoothstep(.002,.048,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
    gl_Position = vec4(2.,2.,2.,1.);
    vFlake = vec4(0.);
    vColor = vec3(0.);
    if(vis < .001) return;
    vec4 mv = viewMatrix * vec4(worldCenter,1.);
    if(mv.z>-.4) return;
    vec4 center = projectionMatrix * mv;
    if(any(greaterThan(abs(center.xy),vec2(center.w*1.04)))) return;
    vec2 top = texture2D(uLzShelter,uv).rg;
    vec2 prev = uv-uSnowFlow.zw*(.14*uLzBounds.z);
    float upwind = texture2D(uLzShelter,prev).r;
    float indoorFade = smoothstep(.04,.27,worldCenter.y-top.r)*
       smoothstep(-.12,.22,worldCenter.y+fall*.14-upwind);
    indoorFade *= mix(.30+.42*aStyle.x,1.,smoothstep(-1.,.38,worldCenter.y-floor(top.g)));
    ${liudongRainClip}
    for(int i=0;i<6;i++) {
      if(i>=uRoomCount) break;
      vec3 delta=max(uRoomLo[i].xyz-worldCenter,worldCenter-uRoomHi[i].xyz);
      indoorFade *= smoothstep(.0,.34,max(max(delta.x,delta.y),delta.z));
    }
    for(int i=0;i<6;i++) {
      if(i>=uCabinCount) break;
      vec3 p=worldCenter-uCabin[i].xyz;
      vec2 dir=uCabinAxis[i].xy;
      if(abs(dot(p.xz,dir))<uCabinAxis[i].w &&
        abs(dot(p.xz,vec2(-dir.y,dir.x)))<uCabinAxis[i].z &&
        p.y< uCabin[i].w && p.y>-.32) indoorFade=0.;
    }
    if(indoorFade < .005) return;

    vec3 warm = vec3(0.);
    for(int i=0;i<6;i++) {
      if(i>=uLampCount) break;
      vec3 delta=uSnowLamps[i].xyz-worldCenter;
      float drop=delta.y;
      float radius=min(1.28+max(drop,0.)*1.13,uSnowLamps[i].w*.58);
      float cone=(1.-smoothstep(.08,1.,dot(delta.xz,delta.xz)/(radius*radius)))*
        smoothstep(-.55,.38,drop)*(1.-smoothstep(.35,1.,drop/uSnowLamps[i].w));
      warm=max(warm,uSnowTints[i].rgb*cone);
    }
    float glow = clamp(warm.r*2.95,0.,1.);
    vec3 white = mix(vec3(1.34,1.43,1.57),vec3(.55,.77,1.13),night);
    vColor=mix(white,vec3(.48,.36,.23)+warm*vec3(3.6,4.1,4.8),glow);
    float size = mix(.015,.052,aStyle.x*aStyle.x);
    // Far specks remain legible without turning into a wall of opaque confetti.
    size = min(.018*(-mv.z),size + .0032*(-mv.z))*(1.+.53*glow);
    float turn=spin*1.5+phase;
    vec2 q=position.xy;
    q.x*=.52+.48*abs(cos(spin));
    q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
    vec2 projected=(mat3(viewMatrix)*vec3(uSnowFlow.z,-fall,uSnowFlow.w)).xy;
    float squall=smoothstep(.76,1.,density);
    q += projected*dot(projected,q)*(.5*squall/(1.+dot(projected,projected)));
    mv.xy+=q*size;
    gl_Position=projectionMatrix*mv;
    float opacity=(.73+.31*aStyle.z)*mix(1.,.87,night)+glow*.53;
    float alpha=vis*indoorFade*opacity*(1.-.145*band)*smoothstep(.0,.24,density);
    vFlake=vec4(position.xy,alpha,(1.-smoothstep(3.,11.,d))*aStyle.x);
  }
`;

const fragment = /* glsl */ `
  varying vec4 vFlake;
  varying vec3 vColor;
  void main() {
    vec2 p=vFlake.xy;
    float r=length(p);
    float edge=.68;
    if (vFlake.w>.05) {
      float angle=atan(p.y,p.x+.00001);
      edge+=vFlake.w*(.17*cos(6.*angle)+.062*sin(3.*angle));
    }
    float core=1.-smoothstep(.08,edge,r);
    float veil=1.-smoothstep(.06,1.,r);
    float alpha=min(.96,vFlake.z*(.75*core+.36*veil));
    if(alpha<.008) discard;
    gl_FragColor=vec4(vColor,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createGeometry() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(MAX * 4),
    style = new Float32Array(MAX * 3);
  let state = 916210;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < MAX; i++) {
    const k = i % 10;
    seed[i * 4] = random();
    seed[i * 4 + 1] = random();
    seed[i * 4 + 2] = random();
    seed[i * 4 + 3] = k < (i < 800 ? 5 : 4) ? 0 : k < 8 || i < 800 ? 1 : 2;
    style[i * 3] = random();
    style[i * 3 + 1] = random();
    style[i * 3 + 2] = random();
  }
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 3));
  return g;
}

export function createSnowfall(group, shared, engine) {
  const u = {
    uLzBounds: shared.uLzBounds,
    uLzShelter: shared.uLzShelter,
    uSnowAir: { value: new THREE.Vector4() },
    uSnowFlow: { value: new THREE.Vector4() },
    uSnowLamps: { value: vectors(6) },
    uSnowTints: { value: vectors(6) },
    uLampCount: { value: 0 },
    uRoomLo: { value: vectors(ROOMS) },
    uRoomHi: { value: vectors(ROOMS) },
    uRoomCount: { value: 0 },
    uCabin: { value: vectors(CARS) },
    uCabinAxis: { value: vectors(CARS) },
    uCabinCount: { value: 0 },
    uSnowPhase: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'LiuzhouSnowShader',
    uniforms: u,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: true,
  });
  // Retain a single shader while this world is alive. Rechecking a program's link
  // status on every new storm can force a synchronous GPU readback. No instance
  // buffers or neighbourhood textures need to live past their respective effects.
  let mesh = null,
    program = null;
  function start() {
    if (mesh) return;
    mesh = new THREE.Mesh(createGeometry(), mat);
    mesh.name = 'LiuzhouSnowfall';
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.renderOrder = 9;
    mesh.userData.obstacle = false; // collision-allow-passthrough: instanced atmospheric particles
    mesh.userData.skipAnimeOutline = true;
    mesh.userData.skipPlanarReflection = true;
    group.add(mesh);
    // Compile the actual composer variant while building the first shelter index.
    // Do not retain the resolved mesh or its CPU buffers through the promise.
    program ??= engine?.compileForScene?.(mesh)?.then(
      () => undefined,
      () => undefined
    );
  }

  function stop() {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh = null;
    u.uLampCount.value = u.uRoomCount.value = u.uCabinCount.value = 0;
  }

  function setEnclosures(camera, rooms, trains, range) {
    let count = 0;
    for (const b of rooms) {
      if (
        camera.x < b.minX - range ||
        camera.x > b.maxX + range ||
        camera.z < b.minZ - range ||
        camera.z > b.maxZ + range
      )
        continue;
      u.uRoomLo.value[count].set(b.minX, b.minY, b.minZ, 0);
      u.uRoomHi.value[count++].set(b.maxX, b.maxY, b.maxZ, 0);
      if (count === ROOMS) break;
    }
    u.uRoomCount.value = count;

    // Read existing public transforms only. No changes to rolling stock or its colliders.
    count = 0;
    for (let t = 0; t < (trains?.trainCount || 0) && count < CARS; t++) {
      const mid = trains.getCarTransform(t, 1);
      if (!mid || mid.position.distanceToSquared(camera) > (range + 22) ** 2) continue;
      for (let car = 0; car < 3; car++) {
        const tr = car === 1 ? mid : trains.getCarTransform(t, car);
        const p = tr.position,
          f = tr.forward;
        u.uCabin.value[count].set(p.x, p.y, p.z, 4.05);
        u.uCabinAxis.value[count++].set(f.x, f.z, 1.72, 6.08);
      }
    }
    u.uCabinCount.value = count;
  }

  function update(state, night, profile, camera, rooms, cityLights, trains) {
    const s = state.snowIntensity;
    const phase = ((state.seed % 577) / 577) * Math.PI * 2;
    u.uSnowPhase.value = phase;
    u.uSnowAir.value.set(state.time % 4096, s, night, profile.range);
    u.uSnowFlow.value.set(
      (state.driftX + state.waveX) % 4096,
      (state.driftZ + state.waveZ) % 4096,
      state.windX,
      state.windZ
    );
    u.uLampCount.value = cityLights?.copyLampField?.(u.uSnowLamps.value, u.uSnowTints.value, profile.lamps) || 0;
    setEnclosures(camera, rooms, trains, profile.range);
    mesh.geometry.instanceCount = Math.ceil(profile.flakes * s);
    mesh.visible = mesh.geometry.instanceCount > 0;
  }

  // Same oriented volume as the particle shader, for ambient wind and position probes.
  function insideCabin(x, y, z) {
    for (let i = 0; i < u.uCabinCount.value; i++) {
      const origin = u.uCabin.value[i],
        axis = u.uCabinAxis.value[i];
      const dx = x - origin.x,
        dz = z - origin.z,
        h = y - origin.y;
      if (
        h > -0.32 &&
        h < origin.w &&
        Math.abs(dx * axis.x + dz * axis.y) < axis.w &&
        Math.abs(dz * axis.x - dx * axis.y) < axis.z
      )
        return true;
    }
    return false;
  }

  function dispose() {
    stop();
    // Three polls material properties while compileAsync is pending.
    if (program) program.then(() => mat.dispose());
    else mat.dispose();
  }
  return {
    get mesh() {
      return mesh;
    },
    start,
    stop,
    update,
    insideCabin,
    dispose,
  };
}
