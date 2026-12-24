import * as THREE from 'three';
import { createSnowShelter } from './SnowShelter.js';
import { createSnowSurfaces } from './SnowSurfaces.js';
import { createSnowfall, SNOW_TIERS } from './Snowfall.js';

// Independent visual effects. No weather state is written to player, traffic or physics.
export function createSnowSystem({
  engine,
  mapCtx,
  worldClock,
  indoorManager,
  cityLights,
  monorail,
  sound,
  perfManager,
}) {
  const uniforms = { uLzBounds: { value: new THREE.Vector4(0, 0, 0, 0) }, uLzShelter: { value: null } };
  const surfaces = createSnowSurfaces(engine, uniforms);
  const shelter = createSnowShelter({ engine, mapCtx, indoorManager, uniforms });
  const stats = {
    active: false,
    ready: false,
    tier: '',
    flakes: 0,
    lamps: 0,
    draws: 0,
    shelter: shelter.stats,
    sheltered: false,
    materials: surfaces.count(),
    rooms: 0,
    cabins: 0,
    adaptive: 0,
  };
  let snow = null,
    loadTime = 0,
    frames = 0,
    stressed = 0,
    stable = 0;
  const reduced = Object.fromEntries(
    Object.entries(SNOW_TIERS).map(([key, p]) => [
      key,
      [
        p,
        { flakes: Math.floor(p.flakes * 0.78), lamps: p.lamps, range: p.range * 0.8 },
        { flakes: Math.floor(p.flakes * 0.6), lamps: 2, range: Math.max(24, p.range * 0.63) },
      ],
    ])
  );

  function profileFor(dt) {
    const tier = perfManager.getTier();
    if (tier !== stats.tier) {
      stats.tier = tier;
      stats.adaptive = loadTime = frames = stressed = stable = 0;
    }
    if (dt > 0 && dt < 0.15) {
      loadTime += dt;
      frames++;
      if (loadTime >= 2) {
        const fps = frames / loadTime;
        if (fps < 28) {
          stressed++;
          stable = 0;
        } else if (fps > 45) {
          stable++;
          stressed = 0;
        } else {
          stressed = stable = 0;
        }
        if (stressed >= 2) {
          stats.adaptive = Math.min(2, stats.adaptive + 1);
          stressed = 0;
        }
        if (stable >= 4) {
          stats.adaptive = Math.max(0, stats.adaptive - 1);
          stable = 0;
        }
        frames = loadTime = 0;
      }
    }
    return (reduced[tier] || reduced.balanced)[stats.adaptive];
  }

  function reset() {
    if (!stats.active) return;
    snow?.stop();
    surfaces.reset();
    shelter.reset();
    stats.active = stats.ready = stats.sheltered = false;
    stats.flakes = stats.lamps = stats.draws = stats.rooms = stats.cabins = 0;
    stats.tier = '';
    sound?.setSnowWind?.(0, 0, false);
  }

  function update(dt, night, clay) {
    const w = worldClock.getConditions();
    if (!w.active || clay) {
      reset();
      return;
    }
    const camera = engine.camera.position;
    const profile = profileFor(dt);
    stats.active = true;
    stats.ready = shelter.update(camera, dt, stats.tier === 'mobile' ? 0.7 : 1.05);
    // Keep accumulation off until the target neighbourhood is available after a jump.
    surfaces.update(w, night, stats.ready);
    if (w.snowIntensity > 0.001) {
      snow ??= createSnowfall(worldClock.rainMesh, uniforms, engine);
      snow.start();
      if (stats.ready) snow.update(w, night, profile, camera, shelter.getRooms(), cityLights, monorail?.trains);
      else snow.mesh.visible = false;
    } else snow?.stop();
    stats.sheltered = blocked(camera.x, camera.y, camera.z);
    sound?.setSnowWind?.(w.snowIntensity, w.windSpeed, stats.sheltered);
    const mesh = snow?.mesh;
    const u = mesh?.material.uniforms;
    stats.flakes = mesh?.visible ? mesh.geometry.instanceCount : 0;
    stats.draws = stats.flakes > 0 ? 1 : 0;
    stats.lamps = u?.uLampCount.value || 0;
    stats.rooms = u?.uRoomCount.value || 0;
    stats.cabins = u?.uCabinCount.value || 0;
    stats.materials = surfaces.count();
  }

  function blocked(x, y, z) {
    return shelter.blocked(x, y, z) || Boolean(snow?.mesh?.visible && snow.insideCabin(x, y, z));
  }

  function register(group) {
    surfaces.register(group);
    shelter.invalidate();
  }
  // Excursion islands are mounted on first arrival, after the regular city layers.
  const districts = engine.layers.get('LandmarksLayer')?.getObjectByName('LivingDistricts');
  const onZone = (event) => {
    const group = event.child;
    queueMicrotask(() => {
      if (group.parent === districts) register(group);
    });
  };
  districts?.addEventListener('childadded', onZone);
  function dispose() {
    districts?.removeEventListener('childadded', onZone);
    reset();
    snow?.dispose();
    snow = null;
    shelter.dispose();
    surfaces.dispose();
  }
  return {
    update,
    register,
    prepareChunk: surfaces.prepareChunk,
    dispose,
    stats,
    blocked,
    heightAt: shelter.heightAt,
  };
}
