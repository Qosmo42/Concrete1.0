import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { swimStart, swimStep } from '../../src/game/fishing/AquariumSchool.js';
import { createPlayerProgressStore } from '../../src/game/PlayerProgressStore.js';
import { fishSignature, readCollection } from '../../src/game/fishing/FishCollection.js';

function checkSchool(slots, halfX, low, high) {
  const fish = Array.from({ length: slots }, (_, slot) => {
    const { x, y, z, dir } = swimStart(slot, slots, halfX, low, high);
    const cruiseSpeed = slot % 6 === 5 ? .21 : .24 + slot % 3 * .035;
    return { slot, pos: new Vector3(x,y,z), vel: new Vector3(dir * cruiseSpeed, 0, .01), target: new Vector3(),
      preferredY: y, cruiseSpeed, excitement: 0, retargetTimer: 0 };
  });
  let obscured = 0, moved = 0;
  for (let frame = 0; frame < 900; frame++) {
    const feed = frame >= 540 && frame < 630 ? { x: .23, y: high + .064, z: .055 } : null;
    for (let i = 0; i < slots; i++) swimStep(fish,i,1/30,feed,halfX,low,high);
    for (const { slot, pos: p, vel } of fish) {
      assert.ok(Math.abs(p.x) <= halfX && Math.abs(p.z) <= .09 && p.y <= high && p.y >= low);
      if (frame >= 540) continue;
      moved += vel.length() / 30;
      for (let j = 0; j < slot; j++) {
        const q = fish[j].pos;
        if (((p.x-q.x)/.132)**2 + ((p.y-q.y)/.072)**2 < 1) obscured++;
      }
    }
  }
  assert(moved > slots * 1.3, '避免鱼群卡在同一位置');
  assert(obscured < slots * 540 * .025, '正视时鱼群不应长时间互相遮挡');
}

export function checkAquarium() {
  for (const dimensions of [[8,.50,.80,1.14],[12,.58,.80,1.21],[18,.66,.80,1.28],[24,.74,.80,1.346],[24,.84,.905,1.57]]) {
    checkSchool(...dimensions);
  }
  console.log('PASS 四档鱼缸 · 逐帧检查 30 秒游动、错位、投喂与水面边界');
  const store = createPlayerProgressStore();
  const fish = (n) => ({ id: 'fish_crucian', weightKg: 0.4 + n / 100, catchId: 'test:' + n });
  const reload = () => store.hydrateFromServer(JSON.parse(JSON.stringify(store.getProfile())));
  for (let n = 0; n < 8; n++) assert.equal(store.addAquariumFish(fish(n)).inAquarium, true);
  assert.equal(store.addAquariumFish(fish(0)).ok, false);
  assert.equal(store.addAquariumFish({ ...fish(10), id: 'curio_drift_bottle' }).ok, false);
  assert.equal(store.addAquariumFish(fish(8)).inAquarium, false);
  reload();
  const before = store.getAquariumFish();
  assert.equal(before.length, 8);
  assert.equal(store.getFishCreel().length, 1);
  assert.equal(store.moveAquariumFish('test:8', 'tank').ok, false);
  assert.equal(store.moveAquariumFish('test:8', 'tank', 'test:2').ok, true);
  assert.equal(store.getAquariumFish()[2].weightKg, 0.48);
  assert.notEqual(fishSignature('tank_8', before), fishSignature('tank_8', store.getAquariumFish()));
  assert.equal(store.moveAquariumFish('test:2', 'release').ok, true);
  assert.equal(store.moveAquariumFish('test:2', 'tank').ok, false);
  assert.equal(store.getAquariumFish().length, 8);
  store.addCoins(999999);
  for (const slots of [12, 18, 24]) {
    const count = store.getAquariumFish().length;
    assert.equal(store.upgradeAquariumTier('tank_' + slots).ok, true);
    for (let n = count; n < slots; n++) assert.equal(store.addAquariumFish(fish(n + 1)).inAquarium, true);
    reload();
    assert.equal(store.getAquariumFish().length, slots);
    assert.equal(store.getAquariumCapacity(), slots);
    assert.equal(store.upgradeAquariumTier('tank_8').ok, false);
  }
  for (let i = 0; i < 24; i++) assert.equal(store.addAquariumFish(fish(25 + i)).inAquarium, false);
  assert.equal(store.addAquariumFish(fish(49)).ok, false);
  assert.equal(store.moveAquariumFish('test:8', 'creel').ok, false);
  reload();
  assert.equal(store.getAquariumFish().length, 24);
  assert.equal(store.getFishCreel().length, 24);
  const old = readCollection({ aquariumFish: [{ id: 'fish_crucian', weightKg: 1 }], fishing: {
    bestWeightById: { fish_crucian: 1, fish_whitebait: 0.26, curio_drift_bottle: 0.21 }
  } });
  assert.deepEqual(old.fishCreel.map(f => f.id), ['fish_whitebait']);
  assert.deepEqual(readCollection(old), old);
  const legacy = readCollection({ aquariumFish: store.getAquariumFish() });
  assert.equal(legacy.aquariumFish.length, 8);
  assert.equal(legacy.fishCreel.length, 16);
  console.log('PASS 鱼缸与鱼护 · 同种多尾、满缸交换、分尾放流、四档容量、旧存档、重载与降级保护');
}
