import * as THREE from 'three';
import { pressedBox } from './VehicleDetails.js';
import { coachGlass, enamel } from './VehicleFinish.js';
import { safeDisposeInstance, mergeWithVertexColors } from './ProceduralAssetUtils.js';

export function box(parts, color, x, y, z, w, h, d, bevel = 0, rot = null) {
  const geo = bevel ? pressedBox(w, h, d, Math.min(w, h, d) * bevel) : new THREE.BoxGeometry(w, h, d);
  parts.push({ geo, color, pos: [x, y, z], rot });
}
export function cylinder(parts, color, x, y, z, top, bottom, height, rot = null, segments = 12) {
  parts.push({ geo: new THREE.CylinderGeometry(top, bottom, height, segments), color, pos: [x, y, z], rot });
}
export function rod(parts, color, a, b, radius, openEnded = false) {
  const start = new THREE.Vector3(...a),
    end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  parts.push({
    geo: new THREE.CylinderGeometry(radius, radius, direction.length(), 6, 1, openEnded),
    color,
    pos: start.lerp(end, 0.5),
    rot: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
  });
}
export function quad(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export function decal(parts, rect, x, y, z, w, h, yaw) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  const [px, py, pw, ph] = rect;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (px + 2 + (pw - 4) * uv.getX(i)) / 1024, 1 - (py + ph - 2 - (ph - 4) * uv.getY(i)) / 512);
  parts.push({ geo, pos: [x, y, z], rot: [0, yaw, 0], keepUv: true });
}

export function sidePanel(parts, color, x, outline, thickness) {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  parts.push({ geo: geo.rotateY(Math.PI / 2), color, pos: [x - thickness / 2, 0, 0] });
}

// Sweep an octagonal cross-section over the nose, roof or tail; each station is z, half-width, bottom, top.
export function shell(parts, color, sections) {
  const rings = sections.map(([z, w, bottom, top]) => {
    const bevel = Math.min(0.09, (top - bottom) * 0.28);
    return [
      [-w + bevel, top],
      [w - bevel, top],
      [w, top - bevel],
      [w, bottom + bevel],
      [w - bevel, bottom],
      [-w + bevel, bottom],
      [-w, bottom + bevel],
      [-w, top - bevel],
    ].map(([x, y]) => [x, y, z]);
  });
  const points = [];
  for (let j = 1; j < rings.length; j++) {
    for (let i = 0; i < 8; i++) {
      const n = (i + 1) % 8,
        a = rings[j - 1],
        b = rings[j];
      points.push(...a[i], ...b[i], ...a[n], ...a[n], ...b[i], ...b[n]);
    }
  }
  for (const [ring, front] of [
    [rings[0], false],
    [rings.at(-1), true],
  ]) {
    for (let i = 1; i < 7; i++) points.push(...ring[0], ...ring[front ? i + 1 : i], ...ring[front ? i : i + 1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.computeVertexNormals();
  parts.push({ geo, color });
}

export function addSpeedReadout(car, material, leftX, y, z) {
  const digits = [];
  for (const x of [leftX, leftX - 0.031]) decal(digits, [0, 352, 96, 144], x, y, z, 0.03, 0.051, Math.PI);
  const readout = new THREE.Mesh(mergeWithVertexColors(digits), material);
  car.lod0Group.add(readout);
  readout.name = 'DigitalSpeed';
  const uv = readout.geometry.attributes.uv;
  const base = uv.clone();
  let lastSpeed = -1;
  const update = car.update;
  car.update = (dt, state = {}) => {
    update(dt, state);
    const speed = Math.min(99, Math.round(Math.abs(state.speed || 0) * 3.6));
    if (speed === lastSpeed) return;
    lastSpeed = speed;
    for (let i = 0; i < uv.count; i++) {
      const digit = i < 4 ? Math.floor(speed / 10) : speed % 10;
      uv.setX(i, base.getX(i) + (digit * 96) / 1024);
    }
    uv.needsUpdate = true;
  };
}

export function assembleCompactCar(p, dims, layout, isRemote) {
  const group = new THREE.Group(),
    near = new THREE.Group(),
    tailgate = new THREE.Group();
  group.name = layout.name;
  group.add(near);
  if (p.hatch) group.add(tailgate);
  function mesh(parent, name, geometry, material = p.paint) {
    const obj = new THREE.Mesh(geometry, material);
    obj.name = name;
    parent.add(obj);
    return obj;
  }
  enamel(p.paint);
  coachGlass(p.glazing);
  const body = mesh(near, layout.name + 'Body', p.body);
  if (p.cargo) mesh(near, 'Flowers', p.cargo, p.flowers);
  const middle = mesh(group, layout.name + 'Middle', p.middle);
  middle.visible = false;
  mesh(near, 'Glazing', p.glass, p.glazing);
  mesh(near, 'Lettering', p.signs, p.lettering);
  if (layout.hinge) tailgate.position.set(...layout.hinge);
  const door = p.hatch && mesh(tailgate, 'Tailgate', p.hatch);
  const rearGlass = p.hatchGlass && mesh(tailgate, 'RearGlass', p.hatchGlass, p.glazing);
  const counter = p.flap && mesh(near, 'Counter', p.flap);
  if (counter) counter.position.set(...layout.counter);
  const wheel = mesh(near, 'Steering', p.steering);
  wheel.position.set(...layout.wheel);
  wheel.rotation.x = 0.26;
  const wheels = [];
  for (const z of layout.axles)
    for (const x of [dims.track / 2, -dims.track / 2]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, dims.wheelR, z);
      near.add(pivot);
      const dual = z < 0 && p.dualWheel;
      const tire = mesh(pivot, 'Wheel', dual || p.wheel);
      if ((dual || layout.mirrorWheels) && x < 0) tire.scale.x = -1;
      wheels.push({ pivot, tire });
    }
  const seatX = layout.seatX ?? 0.36;
  const seatRows = layout.seatRows ?? [[layout.seatY, layout.seatZ]];
  const seats = seatRows.flatMap(([y, z], row) => [seatX, -seatX].map((x, side) => {
    const mount = new THREE.Group();
    mount.position.set(x, y, z);
    group.add(mount);
    return {
      mount,
      name: row === 0 ? (side ? '副驾驶位' : '主驾驶位') : (side ? '后排右座' : '后排左座'),
      exitSide: side ? -1 : 1,
      isDriver: row === 0 && side === 0,
      occupantOffsetY: -0.24,
      eyeOffset: new THREE.Vector3(0, 0.81, -0.12),
    };
  }));
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  // Select one circuit per vertex on the shared prototype. Rear white
  // lenses are reverse lights, independent of headlamps and brake lights.
  if(!p.lamps.hasAttribute('aLampCircuit')) {
    const {position,color}=p.lamps.attributes;
    const circuits=new Uint8Array(position.count);
    for(let i=0;i<position.count;i++){
      const r=color.getX(i),g=color.getY(i),b=color.getZ(i);
      const white = g > .56*r && b > .28*r;
      circuits[i] = white ? (position.getZ(i) < 0 ? 3 : 0) : g > .19*r ? 1 : 2;
    }
    p.lamps.setAttribute('aLampCircuit',new THREE.BufferAttribute(circuits,1));
  }
  lightMat.customProgramCacheKey = () => 'lz-shop-truck-lamps-v2';
  const lampPower = { value: new THREE.Vector4(0.68, 0.42, 0.55, 0.33) };
  lightMat.onBeforeCompile = (shader) => {
    shader.uniforms.uVanLights = lampPower;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aLampCircuit; uniform vec4 uVanLights; varying float vLampPower;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampPower = uVanLights[int(aLampCircuit)];');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLampPower;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLampPower;');
  };
  mesh(group, 'Lights', p.lamps, lightMat);
  const spot = isRemote ? null : new THREE.SpotLight(0xffedcb, 0, 25, 0.5, 0.57, 1.25);
  if (spot) {
    spot.position.set(0, layout.lightY, dims.length / 2);
    spot.target.position.set(0, 0.1, 14);
    group.add(spot, spot.target);
  }
  const hazard = { visible: false };
  let headlights = false,
    hazards = false,
    open = false,
    progress = 0,
    phase = 0,
    lod = 0;
  function pose() {
    if (door) tailgate.rotation.x = progress * layout.openAngle;
    if (counter) counter.rotation.x = ((Math.min(1, Math.max(0, (progress - 0.38) / 0.62)) - 1) * Math.PI) / 2;
  }
  function setStallOpen(value, immediate = false) {
    open = Boolean(value);
    if (immediate) {
      progress = Number(open);
      pose();
    }
  }
  function setLod(value) {
    lod = typeof value === 'string' ? Number(value.slice(-1)) : value;
    group.visible = lod < 2;
    near.visible = lod === 0;
    middle.visible = lod === 1;
    if (rearGlass) rearGlass.visible = lod === 0;
    body.castShadow = !isRemote && lod === 0;
    if (door) door.castShadow = body.castShadow;
    if (spot) spot.visible = lod === 0 && headlights;
  }
  function update(dt, state = {}) {
    const h = Math.min(0.1, Math.max(0, dt));
    headlights = state.headlightsOn ?? headlights;
    hazards = state.hazardsOn ?? hazards;
    phase = hazards ? (phase + h) % 0.76 : 0;
    hazard.visible = hazards && phase < 0.38;
    lampPower.value.set(
      headlights ? 1.45 : 0.68,
      hazard.visible ? 2.4 : 0.42,
      state.braking ? 2.5 : headlights ? 1.35 : 0.55,
      state.reversing || state.speed < -0.15 ? 1.7 : 0.33,
    );
    if (spot) {
      spot.visible = lod === 0 && headlights;
      spot.intensity = spot.visible ? 1.7 + 3 * (state.nightFactor || 0) : 0;
    }
    const steer = state.steer || 0;
    wheel.rotation.z = steer * 2.6;
    // Roll comes from the sprung body only. The road crossfall still
    // applies to the complete assembly, including all four contact patches.
    const roll = state.bodyRoll || 0;
    const lift = Math.tan(roll);
    for (const { pivot, tire } of wheels) {
      pivot.position.y = dims.wheelR - pivot.position.x * lift;
      pivot.rotation.z = -roll;
      if (pivot.position.z > 0) pivot.rotation.y = steer;
      tire.rotation.x += ((state.speed || 0) * h) / dims.wheelR;
    }
    progress = THREE.MathUtils.clamp(progress + (open ? 1 : -1) * h * 1.6, 0, 1);
    pose();
  }
  setLod(0);
  pose();
  return {
    group,
    seats,
    DIMS: dims,
    lod0Group: near,
    parts: {
      headSpotLight: spot,
      hazardGlows: [hazard],
      rearLeftWheel: wheels.find(({ pivot }) => pivot.position.x > 0 && pivot.position.z < 0)?.pivot,
    },
    setLod,
    setLOD: setLod,
    getLod: () => lod,
    ...(door && { getStallOpen: () => open, setStallOpen }),
    update,
    getPopupProgress: () => 0,
    setHeadlights: (v) => {
      headlights = !!v;
      update(0);
    },
    setHazards: (v) => {
      hazards = !!v;
      update(0);
    },
    getHeadlights: () => headlights,
    getHazards: () => hazards,
    dispose: () => safeDisposeInstance(group, { removeFromParent: true }),
  };
}

// Older shop vehicles import the two-seat factory name.
export { assembleCompactCar as assembleTwoSeatCar };
