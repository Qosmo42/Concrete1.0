// src/contracts/visual-api.js
// SHARED CONTRACT between Claude Code (game logic) and Codex (3D visuals).
// This file is FROZEN. Do not edit it. Propose changes in CONTRACT_CHANGES.md
// and wait for the project owner to approve them.

// ---------- World rules ----------
// Units are meters. Y is up. The pitch center is (0, 0, 0). Pitch length runs along Z.
// The home goal is at z = -length/2, the away goal at z = +length/2.
// The home team attacks toward +Z.
// Player root = the point between the feet, on the ground. Rotation 0 = facing +Z.
// Player height is 1.80 m. Ball radius is 0.11 m.
// Claude Code owns ALL positions, rotations and scale of the player and ball roots
// (object3d). Codex never moves, rotates or scales these roots.
// All animations are IN PLACE (no root motion).
// For the ball, Claude Code sets object3d.position only. The visual rolls its own
// inner mesh from setSpin().

export const ENVIRONMENTS = ["street", "training", "stadium"];
export const WEATHER = ["day", "night", "rain_night"];
export const QUALITY = ["low", "medium", "high"];

export const PITCH_SIZE = {
  street:   { length: 24, width: 14, goal: { width: 3.00, height: 2.00, depth: 1.0 } },
  training: { length: 50, width: 34, goal: { width: 7.32, height: 2.44, depth: 2.0 } },
  stadium:  { length: 68, width: 44, goal: { width: 7.32, height: 2.44, depth: 2.0 } },
};
// Street only: solid fence/walls stand at the pitch boundary + 0.5 m on all sides.
// Everywhere: nothing taller than 0.3 m inside pitch + 1.0 m margin, except goals.
export const STREET_WALL_MARGIN = 0.5;
export const PLAY_AREA_MARGIN = 1.0;

// Animation names, timing and reference speeds. Codex authors animations to match.
// contact  = seconds from start when foot/hands touch the ball (Claude releases ball here)
// refSpeed = ground speed (m/s) at which the cycle has no foot sliding at speed = 1
export const ANIMATION_SPEC = {
  idle:              { duration: 2.0, loop: true },
  jog:               { duration: 0.7, loop: true,  refSpeed: 3.5 },
  sprint:            { duration: 0.5, loop: true,  refSpeed: 7.0 },
  dribble:           { duration: 0.6, loop: true,  refSpeed: 4.5 },
  kick:              { duration: 0.6, loop: false, contact: 0.20 },
  pass:              { duration: 0.5, loop: false, contact: 0.18 },
  tackle:            { duration: 0.8, loop: false, contact: 0.25 },
  celebrate:         { duration: 2.5, loop: false },
  keeper_ready:      { duration: 1.2, loop: true },
  keeper_dive_left:  { duration: 1.0, loop: false, contact: 0.40 }, // keeper's own left
  keeper_dive_right: { duration: 1.0, loop: false, contact: 0.40 },
  keeper_catch:      { duration: 0.6, loop: false, contact: 0.15 },
};
// Keeper dives: the body falls and stretches in place. Claude Code moves the root
// sideways (up to 2.5 m) between 0.15 s and 0.55 s of the dive.

export const EFFECTS = ["grass_kick", "shot_trail", "net_ripple", "goal_confetti"];
export const PROPS   = ["cone", "wall_player", "mannequin"];

export const KITS  = ["home_blue", "away_red", "classic_white",
                      "black_gold", "green_stripes", "neon"];
export const BOOTS = ["basic", "speed_red", "gold", "neon"];
export const BALLS = ["classic", "street", "night_glow"];
export const DEFAULT_ITEMS = { kit: "home_blue", boots: "basic", ball: "classic" };

// Shop thumbnails, 256x256 PNG with transparent background. type: "kit" | "boots" | "ball"
export const thumbPath = (type, id) => `/assets/thumbs/${type}_${id}.png`;

/*
  Codex implements all functions below in src/visual/index.js.
  Claude Code implements the same functions with simple shapes in src/visual-stub/index.js.
  The game ALWAYS imports from src/visual/index.js.
  All async functions return Promises. Every object has dispose() that frees GPU memory.

  createRenderer(canvas) -> {
    scene, renderer,
    resize(width, height),
    render(camera),                     // camera is a THREE.PerspectiveCamera owned by Claude Code
    setQuality(quality)                 // one of QUALITY
  }

  loadEnvironment(scene, envId) -> Promise<Environment>      // envId from ENVIRONMENTS
    Environment = {
      pitch: { length, width },                              // must equal PITCH_SIZE[envId]
      goals: [{ side: "home" | "away",
                center: { x, y, z },                         // middle of the goal line, y = 0
                width, height, depth }],
      setWeather(mode),                                      // one of WEATHER
      setScoreboard(home, away, timeText),                   // stadium only, no-op elsewhere
      playGoalReaction(side),                                // crowd + lights; side = goal scored in
      update(dt),
      dispose()
    }

  createPlayer({ role: "field" | "keeper", kit, boots }) -> Promise<PlayerVisual>
    PlayerVisual = {
      object3d,                                              // Claude Code moves/rotates this
      setAnimation(name, { speed = 1, fade = 0.15, onFinish } = {}),  // name from ANIMATION_SPEC
      setKit(kitId), setBoots(bootsId),                      // instant, no new model load
      update(dt),
      dispose()
    }

  createBall({ ballId }) -> Promise<BallVisual>              // ballId from BALLS
    BallVisual = { object3d, setSpin(wx, wy, wz), update(dt), dispose() }   // spin in rad/s

  createProp(type, options) -> Promise<{ object3d, dispose() }>             // type from PROPS

  spawnEffect(type, position, options = {}) -> void          // type from EFFECTS
    options.follow : THREE.Object3D to follow (shot_trail follows the ball)
    options.side   : "home" | "away" (net_ripple, goal_confetti)
*/
