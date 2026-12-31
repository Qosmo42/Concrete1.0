import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import * as T from 'three'
import {
  catalog,
  bodyJoints,
  createClip,
  createActor,
  createPlayer,
  impactAt,
  renderSound,
  mapNames,
} from '../source/kit.mjs'
import * as distribution from '../dist/kestrel.mjs'
import * as standalone from '../dist/motion.mjs'

function near(a, b, tolerance = 1e-6) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' should be within ' + tolerance + ' of ' + b)
}
function snapshot(actor) {
  return actor.rig.list.flatMap((b) => b.matrixWorld.toArray())
}
function allFinite(mesh) {
  for (const attribute of Object.values(mesh.geometry.attributes))
    assert.ok(attribute.array.every(Number.isFinite))
}
function transform(joint) {
  return new T.Vector3().setFromMatrixPosition(joint.matrixWorld)
}
function readGLB(file) {
  const glb = readFileSync(file)
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
}
test('The module, clip entry, manifests and viewer agree', () => {
  assert.equal(catalog.length, 5)
  assert.equal(catalog.flatMap((m) => m.hits).length, 15)
  assert.equal(new Set(catalog.map((m) => m.id)).size, 5)
  assert.deepEqual(distribution.catalog, catalog)
  assert.deepEqual(standalone.catalog, catalog)
  assert.deepEqual(JSON.parse(readFileSync('dist/attacks.json')), catalog)
  assert.deepEqual(JSON.parse(readFileSync('dist/glb/attacks.json')), catalog)
  const doc = readFileSync('dist/index.html', 'utf8')
  assert.ok(doc.includes('Copyright © 2010-2026 three.js authors'))
  assert.equal(doc.match(/data:image\/jpeg;base64,/g).length, mapNames.length + 10)
  assert.doesNotMatch(doc, /<script[^>]+src=|<link[^>]+https?:|data:video\//)
  const motion = readFileSync('dist/motion.mjs', 'utf8')
  assert.doesNotMatch(motion, /data:image|AudioContext|WebGLRenderer/)
  for (const name of mapNames) assert.ok(statSync('source/textures/' + name + '.jpg').size > 1024)
})

for (const move of catalog) {
  const { id, name, hits, duration } = move
  test(name + ' · rig, fixed limb lengths, repeatable sampling and loop seam', () => {
    const a = createActor(id, { effects: true })
    assert.deepEqual(
      a.rig.list.slice(0, 23).map((j) => j.name),
      bodyJoints,
    )
    assert.equal(a.duration, duration)
    assert.equal(a.rig.rate, 120)
    for (const mesh of [a.rig.body, a.rig.weapon]) {
      allFinite(mesh)
      const { skinWeight, skinIndex } = mesh.geometry.attributes
      const count = skinWeight.count
      assert.ok(count > 100)
      assert.ok(skinIndex.array.every((n) => n < a.rig.list.length))
      for (let j = 0; j < count; j++)
        near(skinWeight.getX(j) + skinWeight.getY(j) + skinWeight.getZ(j) + skinWeight.getW(j), 1)
    }
    const origin = snapshot(a)
    let count = 0
    a.fx.root.traverse((m) => {
      if (m.isMesh) {
        allFinite(m)
        count++
      }
    })
    assert.ok(count > 2)
    for (let i = 0; i <= 480; i++) {
      a.seek(i / 120)
      for (const j of a.rig.list) {
        assert.ok(j.matrixWorld.elements.every(Number.isFinite))
        near(j.quaternion.length(), 1)
      }
      for (const s of ['_l', '_r']) {
        const j = a.joints
        near(j['calf' + s].position.length(), 0.465)
        near(j['foot' + s].position.length(), 0.452)
        near(j['lowerarm' + s].position.length(), 0.318)
        near(j['hand' + s].position.length(), 0.359)
      }
      if (id === 'bow') {
        for (const name of ['upper_tip', 'lower_tip'])
          near(a.joints.nock.position.distanceTo(a.joints[name].position), 0.768)
      }
    }
    snapshot(a).forEach((x, j) => {
      const bone = a.rig.list[Math.floor(j / 16)]
      if (bone.scale.x > 0.001) near(x, origin[j])
    })
    const pose = snapshot(a.seek(1.377))
    a.seek(3.25).seek(0.08).seek(1.377)
    assert.deepEqual(snapshot(a), pose)
    const clip = a.clip()
    assert.ok(clip.validate())
    assert.equal(clip.name, name)
    assert.deepEqual(clip.userData.hits, hits)
    const second = createActor(id, { skin: 'warden' })
    assert.deepEqual(second.rig.tracks, a.rig.tracks)
    const mixer = new T.AnimationMixer(second.model)
    const action = mixer.clipAction(clip).play()
    for (const h of hits) {
      mixer.setTime(h.time)
      second.model.updateMatrixWorld(true)
      const truth = snapshot(a.seek(h.time))
      snapshot(second).forEach((v, i) => near(v, truth[i], 0.0001))
    }
    action.stop()
    mixer.uncacheRoot(second.model)
    second.dispose()
    a.dispose()
  })
  test(name + ' · clips and embedded GLB data', () => {
    const c = standalone.createClip(id, { bones: bodyJoints, rename: { pelvis: 'hips' } })
    assert.ok(c.validate())
    assert.ok(c.tracks.some((t) => t.name === 'hips.position'))
    assert.ok(
      c.tracks.every((t) => bodyJoints.includes(t.name.split('.')[0]) || t.name.startsWith('hips.')),
    )
    for (const skin of ['dummy', 'warden']) {
      const obj = readGLB('dist/glb/' + skin + '/' + id + '.glb')
      assert.equal(obj.meshes.length, 2)
      assert.equal(obj.animations.length, 1)
      assert.equal(obj.extras.skin, skin)
      assert.equal(obj.animations[0].name, name)
      assert.deepEqual(obj.animations[0].extras.hits, hits)
      assert.equal(obj.images.length, skin === 'dummy' ? 12 : 24)
      for (const image of obj.images) {
        assert.equal(image.uri, undefined)
        assert.ok(obj.bufferViews[image.bufferView].byteLength > 1024)
      }
      for (const sampler of obj.animations[0].samplers) {
        const input = obj.accessors[sampler.input]
        assert.equal(input.count, 481)
        assert.deepEqual(input.min, [0])
        assert.deepEqual(input.max, [4])
      }
    }
  })
  test(name + ' · stereo sound and exported waveform', () => {
    for (const skin of ['dummy', 'warden']) {
      const wav = readFileSync('dist/audio/' + skin + '/' + id + '.wav')
      assert.equal(wav.readUInt32LE(24), 48000)
      assert.equal(wav.readUInt16LE(22), 2)
      assert.equal(wav.length, 44 + 4 * 48000 * duration)
      const mix = renderSound(id, { skin })
      assert.equal(mix.duration, duration)
      assert.equal(mix.channels.length, 2)
      for (const [i, ch] of mix.channels.entries()) {
        assert.ok(ch.every((v) => Number.isFinite(v) && Math.abs(v) <= 1))
        for (let j = 99; j < ch.length; j += 457)
          assert.equal(wav.readInt16LE(44 + j * 4 + 2 * i), Math.round(ch[j] * 32767) || 0)
        for (const h of hits) {
          const p = Math.round(h.time * mix.sampleRate)
          assert.ok(ch.subarray(p - 160, p + 1650).some((v) => Math.abs(v) > 0.01))
        }
      }
      assert.notDeepEqual(mix.channels[0], mix.channels[1])
    }
  })
}

test('Bow · an arrow follows the string until the brace point and then flies free', () => {
  const a = createActor('bow')
  for (const [i, h] of catalog.at(-1).hits.entries()) {
    const arrow = a.joints['arrow_' + (i + 1)]
    const nock = a.joints.nock
    for (const d of [-2, 0, 0.5, 1]) {
      a.seek((h.frame + d) / 60)
      near(arrow.scale.x, 1)
      near(transform(arrow).distanceTo(transform(nock)), 0, 2e-6)
    }
    a.seek((h.frame + 3) / 60)
    assert.ok(transform(arrow).distanceTo(transform(nock)) > 0.5)
    a.seek((h.frame + 12) / 60)
    assert.ok(arrow.scale.x > 0 && arrow.scale.x < 0.001)
  }
  a.dispose()
})
test('A long update emits every crossed event in order at its exact world pose', () => {
  const scene = new T.Group()
  scene.position.set(-2, 0.4, 3)
  scene.rotation.y = 0.532
  const hits = [],
    finishes = []
  const p = createPlayer(scene, {
    onHit(event, player) {
      near(event.time, player.time)
      hits.push(event)
    },
    onFinish: (e) => finishes.push(e),
  })
  const spawn = new T.Vector3(1, 2, 3)
  const opts = { yaw: 0.7, scale: 0.79, speed: 2 }
  for (const m of catalog) {
    hits.length = 0
    p.warm(m.id).cast(m.id, spawn, opts)
    const actor = p.actor
    assert.equal(p.group.children.length, 1)
    const expected = m.hits.map((h) => impactAt(actor, h))
    near(p.time, 0)
    p.update(1).pause().update(6)
    near(p.time, 2)
    p.resume().update(1.3)
    assert.equal(p.playing, false)
    assert.equal(p.time, 4)
    assert.deepEqual(
      hits.map((h) => h.frame),
      m.hits.map((h) => h.frame),
    )
    assert.deepEqual(finishes.at(-1), { id: m.id, cycle: 0 })
    for (const [i, e] of hits.entries()) {
      near(e.position.distanceTo(expected[i].position), 0)
      near(e.direction.length(), 1)
      assert.equal(e.contacts.length, m.id === 'daggers' ? 2 : 1)
      assert.equal(e.id, m.id)
      assert.equal(e.cycle, 0)
    }
    p.cast(m.id, spawn, opts)
    assert.equal(p.actor, actor)
    p.stop()
    assert.equal(p.group.children.length, 0)
  }
  assert.equal(finishes.length, catalog.length)
  p.dispose()
  assert.equal(scene.children.length, 0)
})
test('World transforms carry hit positions and rotate directions', () => {
  const scene = new T.Group()
  const ground = new T.Group()
  scene.add(ground)
  const p = createPlayer(ground)
  p.cast('hammer')
  const reference = impactAt(p.actor, 138)
  ground.position.set(1, 0.5, 4)
  ground.rotation.y = 0.76
  p.cast('hammer', [-1, 0, 2], { yaw: -0.5, scale: 2 })
  const actual = impactAt(p.actor, 138)
  const expected = reference.position.applyMatrix4(p.group.matrixWorld)
  near(actual.position.distanceTo(expected), 0)
  near(actual.direction.distanceTo(reference.direction.transformDirection(p.group.matrixWorld)), 0)
  p.dispose()
})
test('Seeking skips events, loop boundaries fire once and callbacks can recast', () => {
  const events = []
  const p = distribution.createPlayer(new T.Scene(), {
    onHit: (e, player) => {
      events.push([e.frame, e.cycle])
      if (e.id === 'spear') player.cast('daggers')
    },
  })
  p.cast('bow', [0, 0, 0], { loop: true })
    .seek(50 / 60)
    .update(8)
  assert.deepEqual(events, [
    [146, 0],
    [50, 1],
    [146, 1],
    [50, 2],
  ])
  near(p.time, 50 / 60)
  events.length = 0
  p.cast('greatsword')
    .update(49 / 60)
    .update(0)
    .update(0.001)
  assert.deepEqual(events, [[49, 0]])
  p.cast('spear').update(9)
  assert.equal(p.actor.id, 'daggers')
  near(p.time, 0)
  p.dispose()
  const silent = createPlayer(new T.Group())
  silent.cast('bow', [0, 0, 0], { loop: true }).update(40000.75)
  assert.equal(silent.cycle, 10000)
  near(silent.time, 0.75)
  silent.dispose()
})
test('Attachments, cleanup and invalid input', () => {
  const parent = new T.Scene()
  const a = createActor('daggers')
  const prop = new T.Group()
  const detach = a.attach('hand_l', prop)
  assert.equal(prop.parent, a.joints.hand_l)
  detach()
  assert.equal(prop.parent, null)
  a.attach('hand_r', prop)
  assert.throws(() => a.attach('hand_l', a.model), TypeError)
  assert.throws(() => impactAt(a, -3), RangeError)
  assert.throws(() => a.attach('wrong', prop), RangeError)
  assert.throws(() => a.seek(Infinity), RangeError)
  parent.add(a.model)
  a.dispose()
  a.dispose()
  assert.equal(prop.parent, null)
  assert.equal(parent.children.length, 0)
  assert.throws(() => a.seek(0), /disposed/)
  assert.throws(() => createActor('bow', { rate: 0 }), RangeError)
  assert.throws(() => createActor('bow', { skin: 'missing' }), RangeError)
  assert.throws(() => createClip('typo'), RangeError)
  assert.throws(() => createClip('hammer', { bones: [] }), RangeError)
  assert.throws(() => createPlayer({}), TypeError)
  const p = createPlayer(parent)
  p.cast('bow')
  assert.throws(() => p.cast('bow', [1, 2]), TypeError)
  assert.throws(() => p.update(-1), RangeError)
  assert.throws(() => {
    p.speed = 0
  }, RangeError)
  p.dispose()
  assert.throws(() => p.cast('spear'), /disposed/)
})
