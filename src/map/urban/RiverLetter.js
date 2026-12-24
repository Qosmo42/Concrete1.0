import { foldHull } from './PaperBoat.js';
import { DoubleSide, Group } from 'three';
import { PAPER_BOATS } from '../../game/NotesWalk.js';
import { streetParts } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';

// 一只折纸小船在九个相距百米以上的点位间复用。俯瞰和室内不显示，靠近时才摆出。
// collision-allow-passthrough: 纸船为可拾取的微小信物，石桌和书桌由场地各自提供碰撞。
export function createRiverLetter(city, lib) {
  const root = new Group(),
    model = foldPaperBoat(lib),
    spark = new Group();
  root.name = 'LettersOnTheRiver';
  root.userData.noMerge = true;
  root.visible = false;
  root.add(model, spark);
  city.add(root);
  const light = createLightPools(lib, 0.39);
  addFireflies(spark, light, lib);
  return animateLetter(root, model, spark);
}

export function foldPaperBoat(lib) {
  const model = new Group();
  const paper = streetParts();
  foldHull(paper);
  const optics = { side: DoubleSide, day: 0.42, fill: 1.13 };
  paper.finish(model, 'JadePaperBoat', lib, optics);
  return model;
}

function addFireflies(spark, light, lib) {
  const dust = streetParts();
  for (let i = 0; i < 5; i++) {
    const x = Math.cos(i * 2.37) * 0.62,
      z = Math.sin(i * 2.37) * 0.41,
      h = 0.57 + 0.258 * Math.sin(i * 1.27);
    const glint = dust(i % 2 ? 0xffdd85 : 0xfff2af);
    glint.pushCylinder(x, h - 0.07, z, 0.001, 0.036, 0.07, 4);
    glint.pushCylinder(x, h, z, 0.036, 0.001, 0.092, 4);
    light.halo([x, h, z], 0.19, 0xffac39, 0.63);
  }
  dust.finish(spark, 'JadePaperBoatFlakes', lib, { day: 0.74, fill: 2.26 });
  light.pool([0, 0.04, 0], 0.884, 0.572, 0xfde069, 0.55);
  light.halo([0, 0.33, 0], 0.93, 0xffc95d, 0.32);
  light.finish(spark, 'JadePaperBoatGlow');
}
function animateLetter(root, model, spark) {
  let next = 0,
    here = null,
    hasLetter = false;
  function update(elapsed, pos, notes) {
    if (!pos) {
      root.visible = false;
      next = 0;
      return;
    }
    if (elapsed >= next) {
      next = elapsed + 0.132;
      here = null;
      for (const b of PAPER_BOATS) {
        if ((pos.x - b.x) ** 2 + (pos.z - b.z) ** 2 + (pos.y - b.y) ** 2 < 42 ** 2) {
          here = b;
          break;
        }
      }
      root.visible = !!here;
      if (!here) return;
      const p = here.prop || here;
      root.position.set(p.x, p.y, p.z);
      root.scale.setScalar(here.prop ? (here.place === 'hill' ? 0.885 : 0.624) : 1);
      root.rotation.y = here.yaw;
      hasLetter = notes?.hasCityNote(here.id);
      spark.visible = !hasLetter;
    }
    if (!here || !root.visible) return;
    const pulse = elapsed * 2.12;
    model.position.y = here.prop ? 0.009 : hasLetter ? 0.069 : 0.488 + 0.086 * Math.sin(pulse);
    model.rotation.y = here.prop || hasLetter ? 0 : 0.494 * Math.sin(0.53 * pulse);
    model.rotation.z = here.prop || hasLetter ? 0 : 0.086 * Math.sin(pulse);
    spark.rotation.y = pulse * 0.36;
    spark.position.y = here.prop ? 0 : 0.456 + 0.084 * Math.cos(pulse);
  }
  return {
    update,
    get inFocus() {
      return root.visible && !hasLetter ? here?.prop || here : null;
    },
  };
}
