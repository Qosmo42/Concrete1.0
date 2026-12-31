import * as T from 'three'
import { V, cos, sin, PI } from '../math.mjs'
import { createEffects } from '../fx/index.mjs'
import { court } from './court.mjs'
import { embers } from './cinders.mjs'
import { ageArmor } from './patina.mjs'
import { finishPass } from './post.mjs'
import { stoneNoise } from './noise.mjs'

export function vault(stage, bank, options = {}) {
  const { renderer, camera } = stage
  const scene = new T.Scene()
  const u = { clock: { value: 0 }, uGrain: { value: stoneNoise() }, uStone: { value: bank.maps.stone } }
  for (const key of ['leftA', 'leftB', 'rightA', 'rightB', 'waist', 'impact'])
    u[key] = { value: V(0, 12, 0) }
  scene.environment = stage.env.texture
  scene.environmentIntensity = 0.45
  scene.background = new T.Color().setRGB(0.011, 0.016, 0.026)
  scene.fog = new T.FogExp2(0x172537, 0.034)
  const { root, flames } = court(u)
  embers(root, flames, u)
  scene.add(root)
  const post = finishPass(renderer, options)
  function sun(x, y, z, color, power) {
    const light = new T.DirectionalLight(color, power)
    light.position.set(x, y, z)
    scene.add(light)
    return light
  }
  const sky = new T.HemisphereLight(0x91b2df, 0x6d443a, 0.204)
  scene.add(sky)
  const moon = sun(3.26, 6.4, -3.24, 0xb9d7ff, 2.21)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, {
    left: -4.59,
    right: 4.59,
    bottom: -4.59,
    top: 4.59,
    near: 0.35,
    far: 19,
  })
  moon.shadow.camera.updateProjectionMatrix()
  moon.shadow.radius = 4.3
  moon.shadow.bias = -0.0003
  moon.shadow.normalBias = 0.008
  sun(-3.81, 2.8, 1.2, 0xffa35f, 1.07)
  sun(0.1, 4.92, 3.02, 0xc3d8fa, 0.268)
  const spots = []
  for (const s of [-1, 1]) {
    const lamp = new T.PointLight(0xff7c24, 3.8, 4, 2)
    lamp.position.set(2.664 * s, s === -1 ? 1.107 : 0.967, s < 0 ? -1.548 : -1.982)
    root.add(lamp)
    spots.push(lamp)
  }
  const top = new T.PointLight(0xffb474, 1.4, 4.7, 1.8)
  top.position.set(-1.228, 2.854, -1.7)
  scene.add(top)
  const action = Array.from({ length: 3 }, () => {
    const lamp = new T.PointLight(0xffffff, 0, 4.4, 1.89)
    scene.add(lamp)
    return lamp
  })
  const collection = new Map()
  let current = null,
    show = null
  function select(rig) {
    current?.model.removeFromParent()
    current = rig
    if (show) show.sample(0, false)
    show = null
    if (rig) {
      if (!collection.has(rig)) {
        ageArmor(rig, u)
        collection.set(rig, createEffects(rig, { grain: u.uGrain.value, lights: action }))
      }
      show = collection.get(rig)
      for (const mat of Object.values(rig.mats)) {
        mat.envMap = stage.env.texture
        mat.envMapIntensity = 1.49
      }
      scene.add(rig.model)
    }
  }
  function contacts() {
    const at = (slot, j, x = 0, y = 0, z = 0) =>
      u[slot].value.set(x, y, z).applyMatrix4(current.joints[j].matrixWorld)
    at('waist', 'pelvis')
    at('leftA', 'foot_l', -0.027, -0.089)
    at('leftB', 'foot_l', 0.152, -0.089)
    at('rightA', 'foot_r', -0.027, -0.089)
    at('rightB', 'foot_r', 0.152, -0.089)
    if (current.type === 'hammer') {
      const sign = current.joints.hammer.matrixWorld.elements[5] >= 0 ? -1 : 1
      at('impact', 'hammer', 0.865, 0.279 * sign)
    } else if (current.type === 'greatsword') at('impact', 'greatsword', 1.37)
    else if (current.type === 'daggers') at('impact', 'dagger_r', 0.15)
    else if (current.type === 'spear') at('impact', 'spear', 1.471)
    else u.impact.value.set(0, 12, 0)
  }
  function draw(frame, opts = {}) {
    const t = opts.time ?? frame / 60
    u.clock.value = t
    if (current) contacts()
    show?.sample(frame, opts.effects !== false)
    if (opts.light) opts.light(action, t)
    spots.forEach((lamp, i) => {
      const q = ((t + i * 0.411) * PI) / 2
      lamp.intensity = 3.87 + 0.54 * cos(13 * q) + 0.25 * sin(25 * q) + 0.56 * sin(37 * q)
    })
    post.render(scene, camera, opts.target || null)
  }
  function dispose() {
    select(null)
    for (const show of collection.values()) show.dispose()
    collection.clear()
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    moon.shadow.dispose()
    u.uGrain.value.dispose()
    post.dispose()
  }
  return { draw, select, dispose, scene, action, u, post, moon, root, spots, top, sky }
}
