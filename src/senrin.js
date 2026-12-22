import * as THREE from 'three';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

export function isSenrin(style) {
  return style === 'mega_emerald_cluster' || style === 'mega_platinum_kamuro';
}

// 按发射时的视野选取树旁的空域。发射后保持世界坐标，转动相机不会拖走烟花。
export function planSenrin(camera, side) {
  const forward = camera.getWorldDirection(new THREE.Vector3());
  const pitch = Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1));
  forward.y = 0;
  forward.normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = forward.clone().cross(up);
  const distance = 48;
  const halfY = distance / camera.projectionMatrix.elements[5];
  const halfX = halfY * camera.aspect;
  const y = Math.max(11, camera.position.y + distance * Math.tan(pitch + Math.atan((0.585 * halfY) / distance)));
  const mid = camera.position.clone().addScaledVector(forward, distance);
  mid.y = y;
  const target = mid.clone().addScaledVector(right, halfX * (camera.aspect < 0.8 ? 0.55 : 0.48) * side);
  const start = target.clone().addScaledVector(right, rand(-0.7, 0.7));
  start.y = y - 8;
  return { start, target, right, forward, mid, halfX, halfY };
}

// 左侧升空，记录发射时画面向下的方向，供初爆后的主火花使用。
export function planEmerald(camera) {
  const plan = planSenrin(camera, -1);
  const { start, target, mid, right, halfX, halfY } = plan;
  start.copy(mid).addScaledVector(right, -halfX * 0.8);
  start.y -= halfY * 0.62;
  target.copy(mid).addScaledVector(right, -halfX * 0.55);
  target.y += halfY * 0.225;
  plan.down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
  return plan;
}

// 第二发：从画面中央升空，往右飞，爆照覆盖右侧区域。
export function planEmeraldRight(camera) {
  const plan = planSenrin(camera, 1);
  const { start, target, mid, right, halfX, halfY } = plan;
  start.copy(mid);
  start.y -= halfY * 0.5;
  target.copy(mid).addScaledVector(right, halfX * 0.58);
  target.y += halfY * 0.18;
  plan.down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
  return plan;
}

// 一颗火星共用一条三角带。每个顶点按历史时刻计算含线性阻力的弹道，
// 星头与尾丝沿同一轨迹运动，曝光长度不受帧率影响。
const vertexShader = /* glsl */ `
  attribute vec4 originTime;
  attribute vec4 velocityLife;
  attribute vec4 burn;
  attribute vec4 pigment;
  uniform float clock;
  varying vec3 radiance;
  varying vec3 uvAge;
  void main() {
    float age = clock - originTime.w;
    float life = velocityLife.w;
    if (age <= 0.0 || age >= life) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    float f = age / life;
    float tail = position.y;
    float t = age - min(age, burn.z) * tail;
    float drag = burn.x;
    vec3 terminal = vec3(0.0, -burn.y / drag, 0.0);
    vec3 dv = velocityLife.xyz - terminal;
    float decay = exp(-drag * t);
    vec3 pos = originTime.xyz + dv * ((1.0 - decay) / drag) + terminal * t;
    vec3 velocity = dv * decay + terminal;
    vec4 mv = modelViewMatrix * vec4(pos, 1.);
    vec3 v = mat3(modelViewMatrix) * velocity;
    vec2 tangent = v.xy - mv.xy * v.z / mv.z;
    vec2 side = normalize(vec2(-tangent.y, tangent.x) + vec2(1e-5));
    // 保留细亮芯及两侧柔光，末端收尖。
    mv.xy += side * position.x * burn.w * (1.0 - 0.64 * tail);
    gl_Position = projectionMatrix * mv;
    float seed = pigment.w;
    float flicker = sin(t * 37. + seed) * sin(t * 19. + seed * 3.);
    float ember = smoothstep(.18, .78, f);
    vec3 hot = mix(pigment.rgb, vec3(.92, .21, .022), ember * .96);
    float fade = (1. - smoothstep(.42, 1., f)) * smoothstep(2., 6., pos.y);
    float sparkle = mix(1., .58 + .55 * flicker, ember);
    // 密集起爆时压低重叠的星焰，长柳在垂落阶段转为琥珀金。
    float opening = mix(.23, 1., smoothstep(.0, .24, age));
    radiance = hot * fade * sparkle * opening * (.85 + .13 * flicker);
    uvAge = vec3(position.x, tail, t * 77. + seed);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 radiance;
  varying vec3 uvAge;
  void main() {
    float x = uvAge.x, tail = uvAge.y;
    float core = exp(-x*x*6.5);
    float head = .75 * exp(-tail*18.);
    float dust = .74 + .26 * sin(uvAge.z) * sin(uvAge.z * 2.27);
    float lum = (core + .14 * exp(-x*x*2.5)) * (1. - tail) * (dust + head);
    vec3 color = radiance * mix(vec3(1.), vec3(.51,.21,.058), tail);
    gl_FragColor = vec4(min(color * lum, vec3(1.65)), 1.);
  }
`;

function createTrails(root) {
  const geometry = new THREE.InstancedBufferGeometry();
  const vertices = [],
    indices = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    vertices.push(-1, t, 0, 1, t, 0);
    const j = i * 2;
    if (i < steps) indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  // 快速连放时循环覆盖最早发射的星火，限制显存用量。
  const capacity = 18000;
  const field = (name) => {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attr);
    return attr;
  };
  const origins = field('originTime'),
    velocities = field('velocityLife');
  const burns = field('burn'),
    pigments = field('pigment');
  const clock = { value: 0 };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { clock },
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      forceSinglePass: true,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  root.add(mesh);
  geometry.instanceCount = 0;
  let cursor = 0,
    end = 0,
    written = 0;
  function star(pos, vel, color, life, drag, gravity, exposure, width, energy) {
    written++;
    const i = cursor;
    cursor = (cursor + 1) % capacity;
    geometry.instanceCount = Math.max(geometry.instanceCount, i + 1);
    origins.setXYZW(i, pos.x, pos.y, pos.z, clock.value);
    velocities.setXYZW(i, vel.x, vel.y, vel.z, life);
    burns.setXYZW(i, drag, gravity, exposure, width);
    pigments.setXYZW(i, color.r * energy, color.g * energy, color.b * energy, rand(0, 99));
    end = Math.max(end, clock.value + life);
  }
  function update(dt) {
    clock.value += dt;
    mesh.visible = clock.value < end;
    if (!mesh.visible) {
      clock.value = end = cursor = geometry.instanceCount = 0;
      return;
    }
    if (!written) return;
    for (const attr of [origins, velocities, burns, pigments]) {
      // 一帧内新增的实例通常只占粒子池的一小段。环绕时更新整个缓冲区。
      attr.clearUpdateRanges();
      if (cursor >= written) attr.addUpdateRange((cursor - written) * 4, written * 4);
      attr.needsUpdate = true;
    }
    written = 0;
  }
  return { star, update };
}

// 只在千轮的引爆和子弹开花时写入实例数据。
export function createSenrin(root, triggerFlash, triggerSkyWash, spawnPyroSmoke) {
  let trails;
  const pending = [];
  const comets = [];
  const after = (delay, fire) => pending.push({ delay, fire });
  const color = new THREE.Color();
  const v = new THREE.Vector3();
  const copper = [0xff691c, 0xff8b3b, 0xffba68];
  const blush = [0xffc8b3, 0xffede2, 0xffdbe2, 0xfff9f4];
  const platinum = [0xffbd57, 0xffdf9b, 0xffffed];
  const gold = [0xffb735, 0xffdd8d, 0xffebbd];
  const mint = [0x95ffbc, 0xfaffef, 0xceffe7];

  function bloom(pos, palette, { count, speed, life, exposure, drag, gravity, width, energy, drift }) {
    trails ??= createTrails(root);
    const phase = rand(0, TAU);
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const a = phase + i * 2.399963 + rand(-0.045, 0.045);
      v.set(r * Math.cos(a), y, r * Math.sin(a)).multiplyScalar(speed * rand(0.85, 1.13));
      if (drift) v.add(drift);
      color.setHex(palette[i % palette.length]);
      trails.star(
        pos,
        v,
        color,
        life * rand(0.74, 1.22),
        drag,
        gravity,
        exposure * rand(0.72, 1.2),
        width * rand(0.68, 1.24),
        energy * rand(0.5, 1.4),
      );
    }
  }

  const cometLife = 2.5;
  const cometDrag = 0.44;

  function emerald(plan) {
    const { target, right, down, halfX } = plan;
    triggerFlash(target, 0xffb14a, 8, 12, 0.29, false);
    bloom(target, copper, {
      count: 65,
      speed: 4.1,
      life: 0.39,
      exposure: 0.15,
      drag: 3.1,
      gravity: 3,
      width: 0.095,
      energy: 2.2,
    });
    for (const dx of [-2, 0.8]) {
      v.copy(right).multiplyScalar(dx);
      v.y = rand(-6, -3);
      trails.star(target, v, color.setHex(0xffefc4), 1.25, 0.65, 3.3, 0.26, 0.067, 3.4);
    }
    // 参考图第二支箭头：每向右 100 像素下降约 48 像素，飞至树冠上部。
    const dx = halfX * 0.52;
    const velocity = right.clone().addScaledVector(down, 0.48)
      .multiplyScalar(dx * cometDrag / -Math.expm1(-cometDrag * cometLife));
    trails.star(target, velocity, color.setHex(0xff9a38), cometLife, cometDrag, 0, 0.6, 0.31, 1.8);
    trails.star(target, velocity, color.setHex(0xfff6cd), cometLife, cometDrag, 0, 0.43, 0.145, 4.8);
    comets.push({ plan, velocity, age: 0, nextSpark: 0 });
    // 翠闪有独立的短曝光，亮芯熄灭后留一拍银白碎星。
    after(0.28, () => {
      triggerSkyWash(target, 0x0bff5a, 0.26, 0.38);
      triggerFlash(target, 0xc0ffde, 14, 24, 0.34, false, 0.64);
      spawnPyroSmoke(target, 0x7fffb4, 7, 0.043);
      for (const [x, y, s] of [
        [0, 0, 10],
        [1.32, 0.38, 6],
        [0.63, 1.26, 4.8],
        [-0.85, 0.35, 6.2],
        [0, -0.93, 6.8],
      ]) {
        const pos = target.clone().addScaledVector(right, x);
        pos.y += y;
        bloom(pos, mint, {
          count: 119,
          speed: s,
          life: 0.72,
          exposure: 0.098,
          drag: 2.55,
          gravity: 4,
          width: 0.06,
          energy: 1.74,
        });
        bloom(pos, platinum, {
          count: 56,
          speed: s * 0.52,
          life: 0.55,
          exposure: 0.085,
          drag: 2.2,
          gravity: 3,
          width: 0.052,
          energy: 1.36,
        });
      }
    });
  }

  // 第二发（右半边）：中央升空、往右飞到位后爆照，盖住右侧区域
  function emeraldRight(plan) {
    const { target, right, down, halfX, halfY } = plan;
    triggerFlash(target, 0xffb14a, 9, 13, 0.30, false);
    bloom(target, copper, {
      count: 82,
      speed: 4.8,
      life: 0.46,
      exposure: 0.16,
      drag: 3.0,
      gravity: 3,
      width: 0.10,
      energy: 2.3,
    });
    // 从中央飞往右边的拖尾
    const dx = halfX * 0.5;
    const velocity = right.clone().addScaledVector(down, 0.42)
      .multiplyScalar(dx * cometDrag / -Math.expm1(-cometDrag * cometLife));
    trails.star(target, velocity, color.setHex(0xff9a38), cometLife, cometDrag, 0, 0.6, 0.31, 1.8);
    after(0.26, () => {
      triggerSkyWash(target, 0x0bff5a, 0.24, 0.36);
      triggerFlash(target, 0xc0ffde, 15, 24, 0.34, false, 0.62);
      spawnPyroSmoke(target, 0x7fffb4, 7, 0.043);
      // 爆照要盖住右侧区域：五团主火按画面半宽/半高铺开，而不是缩在爆点附近
      const spreadX = halfX * 0.44;
      const spreadY = halfY * 0.24;
      for (const [fx, fy, s] of [
        [0, 0, 10],
        [0.66, 0.2, 6],
        [0.3, 0.44, 4.8],
        [-0.46, 0.16, 6.2],
        [0, -0.36, 6.8],
      ]) {
        const pos = target.clone().addScaledVector(right, fx * spreadX);
        pos.y += fy * spreadY;
        bloom(pos, mint, {
          count: 119,
          speed: s,
          life: 0.72,
          exposure: 0.098,
          drag: 2.55,
          gravity: 4,
          width: 0.06,
          energy: 1.74,
        });
        bloom(pos, platinum, {
          count: 56,
          speed: s * 0.52,
          life: 0.55,
          exposure: 0.085,
          drag: 2.2,
          gravity: 3,
          width: 0.052,
          energy: 1.36,
        });
      }
    });
    // 右半边的满天菊
    after(1.05, () => emeraldFinale(plan, 1));
  }

  const head = new THREE.Vector3();
  function updateComets(dt) {
    for (let i = comets.length - 1; i >= 0; i--) {
      const comet = comets[i];
      const { plan, velocity } = comet;
      const { target, right } = plan;
      comet.age += dt;
      const t = comet.age;
      // 尾星全部熄灭后留一瞬暗场，再点亮满天小菊。
      if (t >= cometLife + 0.12) {
        emeraldFinale(plan);
        comets.splice(i, 1);
        continue;
      }
      if (t >= cometLife) continue;
      // 与顶点着色器的弹道一致，尾星的寿命不超过主火花的剩余时间。
      const k = -Math.expm1(-cometDrag * t) / cometDrag;
      head.copy(target).addScaledVector(velocity, k);
      while (comet.nextSpark <= t) {
        comet.nextSpark += 0.024;
        v.copy(right).multiplyScalar(rand(-1.7, 1.7));
        v.y = rand(-2.1, 0.2);
        const life = Math.min(rand(0.18, 0.43), cometLife - t);
        trails.star(head, v, color.setHex(0xffb55a), life, 1.4, 4, 0.14, 0.066, 2.3);
      }
    }
  }

  function emeraldFinale({ mid, right, forward, halfX, halfY }, side = -1) {
    // 最远点抽样打散花心，给大菊留出空间，深度差和残余飞速形成近大远小的层次。
    const centers = [];
    // 右边那发要盖住右侧区域，花数与铺开高度都比左边更密更大。
    const count = Math.round(
      THREE.MathUtils.clamp(halfX * (side > 0 ? 2.0 : 1.32), side > 0 ? 24 : 15, side > 0 ? 92 : 54)
    );
    after(0.32, () => triggerSkyWash(mid, 0xff7292, 0.1, 1.12));
    for (let i = 0; i < count; i++) {
      let best = -1,
        x,
        y;
      for (let j = 0; j < 28; j++) {
        // 满天菊只往这一侧铺：左边那发铺左半边，右边那发铺右半边
        const u = side * Math.abs(rand(-0.89, 0.89)) * halfX;
        const h = side > 0 ? rand(-0.4, 0.3) * halfY : rand(-0.27, 0.206) * halfY;
        if (Math.abs(u) < Math.max(halfX * 0.095, 2.6)) continue;
        let nearest = Infinity;
        for (const [cx, cy] of centers) nearest = Math.min(nearest, (cx - u) ** 2 + (cy - h) ** 2);
        if (nearest > best) {
          best = nearest;
          x = u;
          y = h;
        }
      }
      if (best < 0) continue;
      centers.push([x, y]);
      const pos = mid.clone().addScaledVector(right, x).addScaledVector(forward, rand(-2.1, 3.5));
      pos.y += y;
      const early = i % 3 === 0;
      const drift = right.clone().multiplyScalar(x * 0.06);
      drift.y = y * 0.25;
      after(i === 0 ? 0 : early ? rand(0, 0.27) : rand(0.29, 0.68), () => {
        triggerFlash(pos, early ? 0xff9344 : 0xffccbc, 4, 2, 0.25, false, 0.43);
        if (i % 5 === 0) spawnPyroSmoke(pos, 0xee8a75, 5, 0.056);
        const size = rand(0.68, 1.2) * Math.min(1, Math.sqrt(halfX / 17));
        bloom(pos, early ? copper : blush, {
          count: early ? 76 : 112,
          speed: (early ? 5.7 : 8.6) * size,
          life: early ? 1.38 : 1.87,
          exposure: 0.44,
          drag: 1.85,
          gravity: 3.8,
          width: 0.051,
          energy: early ? 1.65 : 1.45,
          drift,
        });
      });
    }
  }

  function kamuro({ target, right, forward, halfX }) {
    const scale = Math.min(1, halfX / 26);
    triggerFlash(target, 0xfff2c7, 10, 12, 0.32, false);
    bloom(target, platinum, {
      count: 121,
      speed: 17 * scale,
      life: 1.26,
      exposure: 0.42,
      drag: 1.86,
      gravity: 3.7,
      width: 0.076,
      energy: 3.0,
    });
    after(0.44, () => {
      triggerFlash(target, 0x96ffcd, 9, 7, 0.34, false);
      spawnPyroSmoke(target, 0x79ffac, 8, 0.085);
      bloom(target, mint, {
        count: 260,
        speed: 9 * scale,
        life: 0.94,
        exposure: 0.14,
        drag: 2.1,
        gravity: 3.4,
        width: 0.053,
        energy: 1.25,
      });
    });
    // 内层先亮，外圈迟一拍。主冠与长柳共用花心和初始扩散方向。
    const phase = rand(0, TAU);
    const count = Math.round(13 + 30 * scale);
    for (let i = 0; i < count; i++) {
      const a = phase + i * 2.399963 + rand(-0.1, 0.1);
      const r = Math.sqrt((i + 0.5) / count);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const pos = target
        .clone()
        .addScaledVector(right, x * 10.4 * scale)
        .addScaledVector(forward, rand(-1.8, 2.2));
      pos.y += y * (3.5 + 1.45 * scale) - 0.15;
      const drift = right.clone().multiplyScalar(x * 2 * scale);
      drift.y = y * 1.65;
      after(0.45 + 0.71 * r + rand(-0.09, 0.12), () => {
        const inner = r < 0.38;
        triggerFlash(pos, inner ? 0x93ffbf : 0xffe4a6, 3, 2, 0.24, false, 0.32);
        bloom(pos, inner ? mint : platinum, {
          count: inner ? 68 : 106,
          speed: rand(5.4, 7.4) * Math.sqrt(scale),
          life: rand(1.45, 2.2),
          exposure: 0.37,
          drag: 1.78,
          gravity: 5.6,
          width: 0.046,
          energy: 1.04,
          drift,
        });
        for (let j = 0; j < 3; j++) {
          v.copy(right).multiplyScalar((x * 3.6 + rand(-2.1, 2.1)) * scale);
          v.y = y * 2.3 + rand(0.3, 3.1);
          v.addScaledVector(forward, rand(-1.4, 1.4));
          trails.star(
            pos,
            v,
            color.setHex(gold[j]),
            rand(3.6, 5.9),
            rand(0.76, 1.05),
            rand(3.5, 4.65),
            rand(0.9, 1.55),
            rand(0.052, 0.082),
            rand(1.15, 2.45),
          );
        }
      });
    }
    after(0.94, () => triggerSkyWash(target, 0xffbf6c, 0.028, 1.25));
  }

  function update(dt) {
    updateComets(dt);
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i].delay -= dt;
      if (pending[i].delay <= 0) {
        pending[i].fire();
        pending.splice(i, 1);
      }
    }
    trails?.update(dt);
  }
  return { emerald, emeraldRight, kamuro, update };
}
