import * as THREE from 'three';
import { markShared } from '../../player/ProceduralAssetUtils.js';
import { makeRandom, paintedMap, promenadeMaterial } from './PromenadeMaterials.js';

let blossomAtlas, tuft;
const TAU = 2 * Math.PI;

// 画两种花冠和两种叶簇。下层低明度叶片封根，侧芽留出能看见栏杆的空隙。
function paintBedding(ctx) {
  const random = makeRandom(1509);
  const hues = [
    ['#163f36', '#225747', '#417655', '#659354', '#9db95f'],
    ['#28493e', '#35633d', '#618839', '#96aa46', '#b2c963'],
    ['#1a4743', '#235948', '#397450', '#658954', '#98b75e'],
    ['#18403e', '#215749', '#348070', '#6e9e61', '#98b864'],
  ];
  const sprays = [['#bd3f6a', '#ed6584', '#ffabc8', '#fff2e4'], ['#e68b39', '#ffca64', '#fff5bc', '#fffde6']];
  function leaf(x, y, a, l, w, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-w, -l * .52, 0, -l);
    ctx.quadraticCurveTo(w, -l * .50, 0, 0);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,241,169,.27)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -l * .74);
    ctx.stroke();
    ctx.restore();
  }
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.translate((k % 2) * 256, Math.floor(k / 2) * 256);
    ctx.beginPath();
    ctx.rect(3, 3, 250, 250);
    ctx.clip();
    const palette = hues[k];
    for (let i = 0; i < 56; i++) {
      const x = 128 + (random() - .5) * 164, y = 251 - random() * 54;
      const a = (x - 128) / 113 + (random() - .5) * .75;
      leaf(x, y, a, 68 + random() * 95, 28 + random() * 12, palette[i % 3]);
    }
    for (let i = 0; i < 25; i++) {
      const x = 28 + random() * 200;
      const y = 68 + random() * 110 + Math.abs(x - 128) * .38;
      ctx.strokeStyle = palette[1];
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(120 + (x - 120) * .75, 243);
      ctx.lineTo(x, y);
      ctx.stroke();
      for (let n = 0; n < 7; n++) {
        const h = n * 11;
        leaf(x + (128 - x) * h * .002, y + h, (n % 2 ? -1 : 1) * (.43 + random()),
          26 + random() * 36, 14 + random() * 11, palette[Math.max(0, 4 - Math.floor(n / 2 + random() * 2))]);
      }
    }
    if (k < 2) {
      const flowers = sprays[k];
      for (let j = 0; j < 6; j++) {
        const x = 36 + random() * 184, y = 48 + random() * 83 + Math.abs(x - 128) * .33;
        for (let n = 0; n < 5; n++) {
          const cx = x + random() * 36 - 18, cy = y + random() * 27 - 13;
          const r = 6 + random() * 9, a = random() * TAU;
          for (let petal = 0; petal < 5; petal++) {
            const angle = a + petal * TAU / 5;
            ctx.fillStyle = flowers[Math.min(3, Math.floor(random() * 2) + (n > 2 ? 1 : 0) + (Math.sin(angle) < 0 ? 1 : 0))];
            ctx.beginPath();
            ctx.ellipse(cx + Math.cos(angle) * .59 * r, cy + Math.sin(angle) * .59 * r, .63 * r, .40 * r, angle, 0, TAU);
            ctx.fill();
          }
          ctx.fillStyle = k ? '#bc612b' : '#ffd884';
          ctx.beginPath();
          ctx.arc(cx, cy, r * .22, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

// 两重弯曲叶扇与上方斜展花序。所有实例共用几何，在不同角度都可见枝叶。
function buildTuft() {
  const xyz = [], uv = [], normals = [], indices = [];
  function fan(x, z, yaw, size, height, spread, cell) {
    const start = xyz.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
    const steps = cell < 2 ? 2 : 1;
    for (let j = 0; j <= steps; j++) {
      const v = j / steps;
      for (let i = 0; i < 3; i++) {
        const u = i / 2, dx = (u - .5) * size, dz = spread * v * v + .075 * (1 - Math.abs(2 * u - 1));
        xyz.push(x + c * dx + s * dz, v * height - .045 - dx * dx * .3, z - s * dx + c * dz);
        uv.push(((cell % 2) + .01 + .98 * u) / 2, 1 - (Math.floor(cell / 2) + .99 - .98 * v) / 2);
        normals.push(s * .38 + c * dx, .9, c * .38 - s * dx);
        if (j && i) {
          const n = start + j * 3 + i;
          indices.push(n - 4, n - 3, n, n - 4, n, n - 1);
        }
      }
    }
  }
  for (let i = 0; i < 4; i++) fan(0, 0, i * TAU / 4, .57, .32 + (i % 2) * .08, .32, 2 + (i % 2));
  fan(0, .1, Math.PI, .56, .56, .26, 0);
  fan(-.1, -.12, .49, .48, .43, .27, 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  return markShared(geo);
}

// 两处街景共享一张花叶图和一套实例几何。种植点由各自已有的花槽提供。
export function mountFlowerSprays(group, lib, placements, name, fill = .18) {
  if (!placements.length) return;
  if (!blossomAtlas) blossomAtlas = paintedMap(512, 512, paintBedding, 'Liuzhou_FlowerSprays');
  if (!tuft) tuft = buildTuft();
  const leaves = promenadeMaterial(lib, {
    map: blossomAtlas, side: THREE.DoubleSide, alphaTest: .42, fill,
  });
  // 看向扇背时也使用同一组向上的叶冠法线，避免背光一侧死黑。
  const compile = leaves.onBeforeCompile, program = leaves.customProgramCacheKey;
  leaves.customProgramCacheKey = () => program() + '_foliage';
  leaves.onBeforeCompile = (shader) => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  const foliage = new THREE.InstancedMesh(tuft, leaves, placements.length);
  foliage.name = name;
  const dummy = new THREE.Object3D();
  for (const [idx, { x, y, z, yaw = 0, scale = 1, h = 1 }] of placements.entries()) {
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw;
    dummy.scale.set(scale, scale * h, scale);
    dummy.updateMatrix();
    foliage.setMatrixAt(idx, dummy.matrix);
  }
  foliage.userData = { obstacle: false, walkable: false, skipAnimeOutline: true };
  foliage.receiveShadow = true;
  group.add(foliage);
}
