# Integrating Kestrel

## Pick an entry point

| Goal | Built file | Package import |
| --- | --- | --- |
| Spawn a complete character, switch attacks and catch hit events | `dist/kestrel.mjs` | `nightglass-kestrel` |
| Create skeletal clips for a matching rig | `dist/motion.mjs` | `nightglass-kestrel/motion` |
| Import a textured, animated model into a DCC tool or engine | `dist/glb/<skin>/<id>.glb` | See [Models](Models.md) |

Both ES modules import `three` from the host application. Use `three@0.187.0`. The `.d.mts` files are optional declarations. Copy both next to the full module for TypeScript. In a local package install, the declarations resolve automatically.

Run `npm ci` and `npm run build` from the repository root. To install from a local archive, run `npm pack` and then `npm install /path/to/nightglass-kestrel-1.0.0.tgz` in the application. Use a bundler that supports module-relative image URLs or pass a texture resolver. The standalone full module embeds the textures.

## Cast and update

Use one player per simultaneous fighter. The first cast builds its rig, solves the motion and simulates the scarf. Warm only the attacks you need during a loading screen. The player reuses one actor per attack.

```js
import { createPlayer, loadKestrelTextures } from 'nightglass-kestrel'

const textures = await loadKestrelTextures()
const fighter = createPlayer(scene, {
  skin: 'warden',
  textures,
  effects: true,
  onHit(event) {
    for (const contact of event.contacts) {
      console.log(event.kind, contact.joint, contact.position)
    }
  },
  onFinish({ id }) {
    console.log(id, 'finished')
  }
})

fighter.warm(['spear', 'bow'])
fighter.cast('spear', [2, 0, 1], { yaw: Math.PI / 2, scale: 1, speed: 1 })
```

Pass elapsed **seconds** to `fighter.update(deltaSeconds)` once per frame, before rendering. The player owns a group under the supplied parent. It faces +X at zero yaw. Positions are in parent-local meters, +Y is up and +Z is the fighter's right. Yaw uses radians. Each cast replaces the current action and resets the group's transform, speed, loop count and start time.

| API | Behavior |
| --- | --- |
| `warm()`, `warm(id)`, `warm(ids)` | Prepare all attacks, one attack or a set of attacks. |
| `cast(id, position, options)` | Accept a three-component array or `Vector3`. Defaults are the origin and `{yaw: 0, scale: 1, speed: 1, start: 0, loop: false}`. |
| `pause()`, `resume()` | Preserve the current pose and time. |
| `seek(seconds)` | Clamp to the four-second action and sample it silently, including cloth and effects. |
| `stop()` | Detach the active model and retain the cache. A completed one-shot otherwise holds its final pose. |
| `dispose()` | Remove the player group, release cached geometry, shaders, materials and skeletons. |
| `actor`, `time`, `speed`, `cycle`, `playing`, `group` | Inspect current state. Assign a positive speed for slow motion or acceleration. |

A shared texture bank can serve multiple fighters. Call `textures.dispose()` once the last one has been disposed. For a quick untextured prototype, skip loading the bank. The defaults are `skin: 'dummy'`, `effects: false` and `rate: 120`. The sampling rate accepts integers from 30 through 480. Changing it requires rebuilding the actor.

## Hit events

The [catalog](../source/motions/index.mjs) and `dist/attacks.json` list all 15 markers. Each marker includes `frame` at 60 fps and `time` in seconds. A single update can cross multiple markers or loop boundaries. Events arrive in chronological order at their sampled poses. The interval excludes the previous time and includes the new time. Seeking directly past a marker never triggers it.

| Event field | Meaning |
| --- | --- |
| `id`, `kind`, `frame`, `time` | Attack, contact label and timestamp within the action |
| `cycle` | Loop index, starting at zero |
| `joint`, `position`, `direction` | Primary socket name, world-space contact point and unit vector along the weapon |
| `contacts` | All contact samples. Twin daggers supply one per blade. |

The marker describes the performance. Use your own collision query for targets, material response and damage. The bow markers identify releases. Each arrow rides the string for another 1.25 editing frames before free flight. The hammer reports the lower face of its head. Weapon direction follows the long axis, so a blade's swing velocity may differ.

`onFinish({id, cycle}, player)` fires once at the end of a non-looping cast. A hit callback can pause, stop, seek or cast another action. Doing so cancels the remaining time in that update. Avoid calling `update` recursively.

## Drive a single actor

For a replay, timeline or custom scheduler, set the absolute time yourself. `impactAt` samples a marker and restores the current pose. An attachment is parented to the requested bone. Configure its local offset and orientation in that bone's coordinates.

```js
import { createActor, impactAt } from 'nightglass-kestrel'

const actor = createActor('bow', { skin: 'dummy' })
scene.add(actor.model)
const detach = actor.attach('hand_r', prop)
actor.seek(1.25)
const release = impactAt(actor, 146)
console.log(release.joint, release.direction, actor.time)
detach()
actor.dispose()
```

`actor.joints` holds the named bones. `actor.rig.body` and `actor.rig.weapon` are separate skinned meshes. `actor.clip()` builds a standard skeletal clip. Choose either an animation mixer or `actor.seek()` to drive the same joints. For manual effects timing, use `actor.fx?.sample(seconds * 60, enabled)`. This low-level method takes editing frames. Existing `createActor` calls need `effects: true` to create `fx`.

## Working with another skeleton

Both Kestrel skins have matching bind poses for the same weapon. The shared body consists of 23 joints. The tails have 32 more. The remainder depends on the prop. The bow includes the right-hand finger joints, limb tips, string center and both arrows.

```js
import { bodyJoints, createClip } from 'nightglass-kestrel/motion'

const clip = createClip('daggers', {
  bones: bodyJoints.filter(name => name !== 'root'),
  rename: { pelvis: 'hips' },
  rate: 120
})
```

This example removes horizontal root travel and changes the pelvis track name. Use it when the host already controls displacement. The clip still includes body lift and spin. Names are matched exactly and filtering uses the original names. `clip.userData.hits` contains the marker times. The clip includes animated channels only.

Renaming requires matching bone axes and rest transforms. For a different skeleton, align the bind poses first, retarget local rotations and rescale root travel to the leg length. Check the feet at planted frames and both hands at each grip. A standard body-only rig needs separate weapon attachment and finger animation. If the hands drift from a two-handed prop, solve the second wrist against the grip after retargeting.

## Sound on the animation clock

The build writes uncompressed 48 kHz stereo WAVs. You can also synthesize a track in memory before the first use. The returned planar PCM has two channels. Share one `AudioContext` and cache the buffers.

```js
import { renderSound } from 'nightglass-kestrel'

const audio = new AudioContext()
const track = renderSound('hammer', { skin: 'warden' })
const buffer = audio.createBuffer(2, track.length, track.sampleRate)
track.channels.forEach((samples, i) => buffer.getChannelData(i).set(samples))

let voice
let startTime
let speed

async function strike() {
  await audio.resume()
  voice?.stop()
  fighter.cast('hammer')
  speed = fighter.speed
  voice = audio.createBufferSource()
  voice.buffer = buffer
  voice.playbackRate.value = speed
  voice.connect(audio.destination)
  startTime = audio.currentTime + 0.025
  voice.start(startTime)
}

function tick() {
  if (!fighter.playing || !voice) return
  const time = Math.max(0, audio.currentTime - startTime) * speed
  fighter.update(Math.max(0, time - fighter.time) / speed)
}
```

Call `strike()` from a user gesture and `tick()` before rendering. Warm `hammer` in advance. This example assumes a constant playback speed. On seek, pause or speed change, stop the old source, create a fresh one and start it at the new `fighter.time` offset. The viewer's [playback implementation](../source/ui/playback.mjs) handles resume, output latency, rate changes and short fades.

## Art and effects

Use a lit scene with an environment map for metal. `loadKestrelTextures()` resolves the included maps. To host your own files, use `loadTextures(name => '/materials/' + name + '.jpg')`. The bank owns the textures. See [Asset notes](Assets.md).

Effects attach to the actor's local frame, so they follow its parent transform. They use custom meshes, additive materials and three point lights. The viewer adds the court lighting and bloom. In a different scene, tune exposure and postprocessing to match your lighting.

## Edit an attack

Change the numeric keys in [source/motions](../source/motions). Times use the 60 fps editing timeline. Positions are in meters and the curve angles use degrees. Keep the times increasing, preserve the 0 and 240 boundary poses, and unwrap multi-turn rotations. The solver samples these curves at 120 Hz by default.

| Track | Columns after the frame |
| --- | --- |
| `body` | Pelvis X, height, Z, yaw, lean, tilt, chest turn, fold, roll, gaze heading, elevation and bank |
| `left`, `right` | Foot X, Z, sole clearance, heading and pitch |
| `grip` for two hands | Shoulder-relative X, Y, Z, relative yaw, pitch, bank, hand separation and optional longitudinal slide |
| `lead`, `rear` | Each dagger's shoulder-relative X, Y, Z, yaw, pitch, bank and optional grip sign |
| `grip` for bow | Offset X, Y, Z, aim heading, elevation, bank, draw and follow-through |
| `string`, `free` | Bowstring displacement and the drawing hand's free position |
| `steps`, `hits` | Footfall frame and weight, or named contact frame |

Rebuild the previews after editing. Update the [effect timing](../source/fx), [synthesizer](../source/sound) and marker data together. Run `npm test` and inspect the four-second seam in the viewer. The [model guide](Models.md) describes the portable exports.
