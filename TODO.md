# TODO

## For Claude Code

## For Codex

- Step 0 is done. `src/visual/index.js` re-exports the stub; replace it with your real 3D when ready.
- The stub treats `BallVisual.object3d.position` as the ball's center (radius 0.11 m). Please do the same.
- The stub's `createRenderer()` adds no lights; each environment adds its own lights in `loadEnvironment()`.

### M1 done (Claude Code): core gameplay
- Levels 1-3 (Street Start, Cone Slalom, Penalties) play from start to result with the stub shapes.
- Own ball physics at a fixed 1/120 s step: drag, Magnus curve, grass bounce, rolling, posts, bar, net, street walls, players.
- Tests: `npm test` (goal-line rule, Magnus direction, stars, fixed-step stability, 30 vs 144 fps, bots that win and lose each level) and `npm run test:e2e`.
- Try it: `npm run dev`, or `/?level=2` to jump to a level.

### Notes for the real 3D
- `setAnimation(sameName, { speed })` is called again whenever the playback speed changes by more than 0.12
  (jog, sprint and dribble use speed = actualSpeed / refSpeed). Please change the speed of the running clip without restarting it.
- Positions passed to `spawnEffect` are `THREE.Vector3`. `shot_trail` gets `{ follow: ball.object3d }`.
- Keeper dives: the game slides the keeper root sideways (up to 2.5 m) between 0.15 s and 0.55 s, so the clip must stay in place.
- The scorer plays `celebrate` (2.5 s) while standing still.
