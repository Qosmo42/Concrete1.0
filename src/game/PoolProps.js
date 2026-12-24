import * as THREE from 'three';
import { POOL_R as R, POOL_X, POOL_Z, POOL_CLOTH as Y } from '../map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { cylPart, mergePartsWithColors } from '../map/landmarks/luobozhou-sunset-bar/LuobozhouBarKit.js';
import { poolColor, poolAim, legalFirst, targetGroup } from './PoolRules.js';

function art(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}

function ballAtlas(ctx) {
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate((i % 4) * 256, Math.floor(i / 4) * 128);
    ctx.fillStyle = '#fff9ed';
    ctx.fillRect(0, 0, 256, 128);
    if (i) {
      ctx.fillStyle = i === 8 ? '#131421' : '#' + poolColor(i).toString(16).padStart(6, '0');
      ctx.fillRect(0, i > 8 ? 39 : 0, 256, i > 8 ? 50 : 128);
      for (const x of [64, 192]) {
        ctx.fillStyle = '#fffcf4';
        ctx.beginPath();
        ctx.arc(x, 64, 20.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#091222';
        ctx.font = '900 ' + (i > 9 ? 29 : 34) + 'px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i), x, 66);
        if (i === 9 || i === 6) ctx.fillRect(x - 6, 79, 12, 2);
      }
    } else {
      ctx.fillStyle = '#db3345';
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.arc(j * 64 + 32, 64, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const y of [16, 112]) {
        ctx.beginPath();
        ctx.ellipse(128, y, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function felt(ctx) {
  const light = ctx.createRadialGradient(250, 511, 18, 255, 523, 600);
  light.addColorStop(0, '#128278');
  light.addColorStop(0.63, '#076b61');
  light.addColorStop(1, '#033b3d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = 'rgba(3,22,46,.038)';
  for (let x = 2; x < 512; x += 4) ctx.fillRect(x, 0, 1, 1024);
  ctx.strokeStyle = 'rgba(217,255,242,.24)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 783);
  ctx.lineTo(512, 783);
  ctx.stroke();
  for (const y of [339, 783]) {
    ctx.fillStyle = '#e4f5de';
    ctx.beginPath();
    ctx.arc(256, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tone-on-tone bauhinia woven into the cloth.
  ctx.translate(256, 512);
  ctx.strokeStyle = 'rgba(176,253,232,.13)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 67, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 5; k++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.bezierCurveTo(-38, -40, -12, -62, 0, -52);
    ctx.bezierCurveTo(12, -62, 38, -40, 0, -11);
    ctx.stroke();
  }
}

function ballShader(atlas) {
  return new THREE.ShaderMaterial({
    uniforms: { atlas: { value: atlas } },
    vertexShader: `
      varying vec2 tile;
      varying vec3 n;
      void main() {
        float id=mod(float(gl_InstanceID),16.0);
        vec2 offset=vec2(mod(id,4.0),3.0-floor(id/4.0));
        tile=(offset+vec2(.012,.024)+uv*vec2(.976,.952))*.25;
        n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 tile;
      varying vec3 n;
      uniform sampler2D atlas;
      void main() {
        vec3 normal=normalize(n);
        float key=max(0.,dot(normal,normalize(vec3(-.33,.55,.78))));
        float light=.25+.44*max(0.,normal.z)+.5*key;
        float spec=pow(max(0.,dot(normal,normalize(vec3(-.32,.55,1.)))),64.);
        vec3 pigment=texture2D(atlas,tile).rgb;
        gl_FragColor=vec4(pigment*light+vec3(.66,.81,1.)*spec*.74,1.);
        #include <colorspace_fragment>
      }`,
  });
}

function shaft() {
  const parts = [];
  function segment(a, b, r, s, color) {
    parts.push(cylPart(s, r, b - a, 10, 0, 0, (a + b) / 2, color, [Math.PI / 2, 0, 0]));
  }
  segment(0, 0.013, 0.007, 0.007, 0x64c9ff);
  segment(0.013, 0.062, 0.007, 0.0078, 0xfffbea);
  segment(0.062, 0.81, 0.0078, 0.014, 0xf3c579);
  segment(0.81, 0.85, 0.014, 0.0143, 0x87effe);
  segment(0.85, 1.19, 0.0143, 0.017, 0x202e55);
  for (let j = 0; j < 6; j++) segment(1.19 + j * 0.038, 1.228 + j * 0.038, 0.017, 0.017, j % 2 ? 0x0c1621 : 0x492952);
  segment(1.418, 1.45, 0.018, 0.017, 0x87effe);
  return mergePartsWithColors(parts, 'BilliardCue');
}

const unit = new THREE.Vector3(),
  spin = new THREE.Quaternion();
const mark = new THREE.Object3D();
const pitch = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, Math.PI / 2, 'ZXY'));
const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2).multiply(pitch);

// Shared between tables. The two racks need only six draw calls in the room.
export function createPoolProps(parent, hall = null) {
  const atlas = art(1024, 512, ballAtlas);
  const surface = art(512, 1024, felt);
  const ballsGeo = new THREE.SphereGeometry(R, 24, 16);
  const ballsMat = ballShader(atlas);
  const shadowGeo = new THREE.CircleGeometry(R * 1.13, 20).rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x001419,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const clothGeo = new THREE.PlaneGeometry(POOL_X * 2 + 0.01, POOL_Z * 2 + 0.01).rotateX(-Math.PI / 2);
  const clothMat = new THREE.MeshBasicMaterial({ map: surface, toneMapped: false });
  const cueGeo = shaft();
  const cueMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lineGeo = new THREE.BoxGeometry(1, 1, 1);
  const white = new THREE.MeshBasicMaterial({ color: 0xf5fffa, toneMapped: false });
  const gold = new THREE.MeshBasicMaterial({ color: 0xd4fb52, toneMapped: false });
  const red = new THREE.MeshBasicMaterial({ color: 0xff6860, toneMapped: false });
  const ringGeo = new THREE.TorusGeometry(R, 0.0034, 5, 28).rotateX(Math.PI / 2);
  const roots = [];
  // A single cloth, shadow and low-poly ball batch covers a whole room.
  // Only tables within arm's reach switch to individually spinning close-ups.
  const lowGeo = hall && new THREE.SphereGeometry(R, 9, 6);
  const tmp = new THREE.Matrix4(),
    hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  function batch(geo, mat, perTable) {
    const m = new THREE.InstancedMesh(geo, mat, hall.tables.length * perTable);
    m.name = 'HallBatch_' + (perTable === 1 ? 'Felt' : geo === lowGeo ? 'Balls' : 'Shadows');
    m.position.set(hall.bx, hall.tables[0].y, hall.bz);
    m.frustumCulled = false;
    m.userData.obstacle = false; // collision-allow-passthrough: on the indoor table cabinet
    m.userData.skipAnimeOutline = true;
    if (perTable !== 1) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(m);
    return m;
  }
  const cloths = hall && batch(clothGeo, clothMat, 1);
  const distant = hall && batch(lowGeo, ballsMat, 16);
  const shade = hall && batch(shadowGeo, shadowMat, 16);
  function build(table) {
    const index = roots.length;
    const base = index * 16;
    const shift = hall && new THREE.Matrix4().makeTranslation(table.lx, 0, table.lz);
    const root = new THREE.Group();
    root.name = 'PoolProps_' + table.id;
    root.position.set(table.x, table.y, table.z);
    root.rotation.y = table.yaw;
    roots.push(root);
    parent.add(root);
    function add(geo, mat, instances = 0) {
      const m = instances ? new THREE.InstancedMesh(geo, mat, instances) : new THREE.Mesh(geo, mat);
      // collision-allow-passthrough: all parts are on top of the permanent billiard_table OBB.
      m.userData.obstacle = false;
      m.userData.skipAnimeOutline = true;
      root.add(m);
      if (instances) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled = false;
      }
      return m;
    }
    if (hall) cloths.setMatrixAt(index, tmp.makeTranslation(table.lx, Y, table.lz));
    else add(clothGeo, clothMat).position.y = Y;
    const balls = add(ballsGeo, ballsMat, 16),
      shadows = shade || add(shadowGeo, shadowMat, 16);
    function detailed(show) {
      if (!hall || balls.visible === show) return;
      balls.visible = show;
      for (let i = 0; i < 16; i++) {
        if (!show) {
          balls.getMatrixAt(i, tmp);
          tmp.premultiply(shift);
        }
        distant.setMatrixAt(base + i, show ? hidden : tmp);
      }
      distant.instanceMatrix.needsUpdate = true;
    }
    if (hall) balls.visible = false;
    const cue = add(cueGeo, cueMat);
    const ray = add(lineGeo, white),
      out = add(lineGeo, gold),
      ghost = add(ringGeo, white);
    const spinQ = Array.from({ length: 16 }, () => new THREE.Quaternion());
    const previous = new Float32Array(32);
    function rack(positions, landscape, frame, next, blend = 0) {
      for (let i = 0; i < 16; i++) {
        const offset = i * 2;
        const point = positions?.[i];
        let x = frame ? frame[offset] : point?.x,
          z = frame ? frame[offset + 1] : point?.z;
        if (next && Number.isFinite(next[offset])) {
          x += (next[offset] - x) * blend;
          z += (next[offset + 1] - z) * blend;
        }
        if (!Number.isFinite(x)) {
          mark.scale.setScalar(0);
          mark.position.set(0, 0.26, 0);
        } else {
          mark.scale.setScalar(1);
          mark.position.set(x, Y + R, z);
          const q = spinQ[i];
          if (frame) {
            const dx = x - previous[offset],
              dz = z - previous[offset + 1];
            if (dx || dz)
              q.premultiply(spin.setFromAxisAngle(unit.set(dz, 0, -dx).normalize(), Math.hypot(dz, dx) / R));
          } else q.copy(landscape ? pitch : upright);
          mark.quaternion.copy(q);
          previous[offset] = x;
          previous[offset + 1] = z;
        }
        mark.updateMatrix();
        balls.setMatrixAt(i, mark.matrix);
        if (hall && !balls.visible) distant.setMatrixAt(base + i, tmp.multiplyMatrices(shift, mark.matrix));
        mark.position.y = Y + 0.0025;
        mark.quaternion.identity();
        mark.updateMatrix();
        shadows.setMatrixAt(hall ? base + i : i, hall ? tmp.multiplyMatrices(shift, mark.matrix) : mark.matrix);
      }
      if (hall && !balls.visible) distant.instanceMatrix.needsUpdate = true;
      balls.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
    }
    function line(m, x, z, dx, dz, d) {
      m.position.set(x + dx * d * 0.5, Y + 0.005, z + dz * d * 0.5);
      m.scale.set(0.006, 0.004, d);
      m.rotation.y = Math.atan2(dx, dz);
    }
    function cueAt(p, a, space) {
      cue.visible = true;
      cue.position.set(p.x - Math.sin(a) * space, Y + R + space * 0.082, p.z + Math.cos(a) * space);
      cue.rotation.set(-0.082, -a, 0, 'YXZ');
    }
    function clear() {
      ray.visible = out.visible = ghost.visible = cue.visible = false;
    }
    function aim(game, p, angle, power) {
      const hit = poolAim(game.balls, p, angle);
      const good = legalFirst(hit.id, targetGroup(game));
      ghost.visible = ray.visible = true;
      ghost.material = !hit.id || good ? white : red;
      ghost.position.set(hit.x, Y + 0.011, hit.z);
      line(ray, p.x, p.z, hit.dx, hit.dz, hit.d);
      out.visible = !!hit.id;
      if (hit.id) {
        const b = game.balls[hit.id];
        out.material = good ? gold : red;
        const d = Math.min(
          0.6,
          hit.nx ? (Math.sign(hit.nx) * POOL_X - b.x) / hit.nx : Infinity,
          hit.nz ? (Math.sign(hit.nz) * POOL_Z - b.z) / hit.nz : Infinity
        );
        line(out, b.x, b.z, hit.nx, hit.nz, Math.max(0.01, d));
      }
      cueAt(p, angle, R + 0.044 + power * 0.095);
      return hit.id;
    }
    clear();
    return { root, rack, clear, aim, cueAt, detailed };
  }
  function dispose() {
    if (hall) {
      for (const m of [cloths, distant, shade]) {
        m.removeFromParent();
        m.dispose();
      }
      lowGeo.dispose();
    }
    for (const r of roots) {
      r.removeFromParent();
      for (const child of r.children) if (child.isInstancedMesh) child.dispose();
    }
    for (const item of [
      atlas,
      surface,
      ballsGeo,
      ballsMat,
      shadowGeo,
      shadowMat,
      clothGeo,
      clothMat,
      cueGeo,
      cueMat,
      lineGeo,
      ringGeo,
      white,
      gold,
      red,
    ])
      item.dispose();
  }
  return { build, dispose };
}
