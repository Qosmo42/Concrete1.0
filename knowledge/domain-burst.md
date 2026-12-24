# Portals that engulf the scene

Use this treatment when an opening or impact releases an environment toward the viewer. For gentle atmospheric changes keep the normal fade. For a local portal leave the surrounding world alone. Inspect the supplied images or clip for evidence at the edges, behind the actor, and on the floor. A user correction overrides the clip.

## Build the transition

1. Find the physical release point and the moment the aperture is clear. Track hand contact, the tear, inner light and surrounding environment separately. Position the release at the opening in local studs. The player owns the camera.
2. Pull light inward, release a textured irregular front, and send two speeds of sparks past the actor. Use short radial shapes mixed with longer streaks. Keep the core visible and vary the silhouette. A solid red ball, uniform star tunnels or a uniform wash across the screen need another pass.
3. Check the foreground first. For a full void, hide the walkable surface visually just before the front clips it. Keep collision active. Delay the distant sky until the moving cloud fills the view. Retain dim embers behind and under the player. Let the original environment return on close.
4. Test from the expected near and far viewing distances. The example uses authored times and radii. It does not detect when a moving camera enters the cloud. Adjust scale and test again if the player stands farther away. Avoid solving distance errors by moving the camera.

## Direction settings

The paired Varco preset uses `world.transition = "burst"`. With a rift_gate recipe, use one interval per gate in order. The generator reads each GateN_open marker and the local centre of GateN_Circle. The interval's last two values control closure. The first two are replaced on the compiled timeline. The floor and tint use world.intervals. The world meshes use their own keys, recorded in world.skyIntervals. Keep the direction file separate from the compiled timeline.

For a different effect, merge this fragment into a video direction file with an Impact marker at 1.0 s and duration at least 3 s. Set one event per interval and use the actual marker name. Pass the direction via `replicate VIDEO --direction FILE --out STUDY` or `exact`. The example is a starting point for art direction.

```json
{
  "world": {
    "transition": "burst",
    "intervals": [[0.8, 1.1, 2.3, 2.9]],
    "hideFloor": true,
    "radius": 768,
    "base": "54000c",
    "color": "c20020",
    "accent": "f30324",
    "burst": {
      "events": [{"marker": "Impact", "center": [0, 4.7, 0.13]}],
      "scale": 1,
      "colors": {"NebulaFront": "f60520", "StarRush": "ff7664"}
    }
  }
}
```

Use scale 0.25 to 4. Allow 136 ms before release and 790 ms of action before closure. Override six-digit RGB values by layer name. The seven local layers are Implosion, Rupture, NebulaFront, RedWake, StarRush, CinderRush and Flare. For palette changes coordinate world.base, color, accent and skyColors (Starfield and Embers) with all seven. Check lighting in Studio as well. Avoid importing a single World layer as a complete environment. It needs the world settings and cue sequence.

## Verify

Use the paired vault's **Varco** note and its full Studio recording. Scrub each opening from 150 ms before release to 800 ms after it. Check the last frame of hand contact, first unobstructed ring, floor edge, centre of the cloud, arrival of the sky and lingering particles. Inspect both pulls, including the horizontal tear. Test rear and downward views, two overlapping plays, cancellation and restored transparency. Compare reduced effects and the mobile build. Build estimates are separate from on-device profiling.

Run `python -I kit/tests/domain_burst_test.py SOURCE` on the full Varco source. It checks both gates, all profiles, a custom event, invalid settings and the fade fallback. The approved source and Studio model are in Desktop/VFX Vault/VFX/Roblox Files/KyronixStudiosVFX Originals/Varco. For an alternate vault layout use the root reported by doctor.
