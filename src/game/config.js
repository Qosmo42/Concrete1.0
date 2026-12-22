// Every gameplay number lives here. Units: meters, seconds, m/s, rad/s.

export const PHYSICS = {
  STEP: 1 / 120, // fixed physics step
  MAX_ACCUM: 0.25, // a slow frame never runs more than this much physics
};

export const BALL = {
  RADIUS: 0.11,
  MASS: 0.43,
  GRAVITY: 9.81,
  RESTITUTION_GRASS: 0.55,
  RESTITUTION_RAIN: 0.45,
  RESTITUTION_POST: 0.6,
  RESTITUTION_WALL: 0.6,
  RESTITUTION_PLAYER: 0.3,
  BOUNCE_KEEP_HORIZONTAL: 0.88, // horizontal speed kept on a grass bounce
  SETTLE_SPEED: 0.6, // slower vertical impacts stop bouncing and roll
  // Rolling: a 10 m/s ground pass stops after about 27 m (rolling + air drag together).
  ROLL_DECEL: 1.23,
  ROLL_DECEL_RAIN_FACTOR: 0.65, // rain: rolling friction -35%
  // Air: quadratic drag a = -DRAG_K * |v| * v  (0.5 * rho * Cd * A / m)
  DRAG_K: 0.0133,
  // Magnus: a = MAGNUS_K * (spin x v). Curve shots bend 1-3 m over 25 m.
  MAGNUS_K: 0.018,
  SPIN_DECAY_AIR: 0.12, // per second
  SPIN_DECAY_GROUND_Y: 4, // per second, side spin dies quickly on grass
  ROLL_SPIN_ALIGN: 14, // how fast spin matches rolling on the ground
  POST_RADIUS: 0.06,
  NET_DAMPING: 9, // per second inside the net
  NET_BACK_RESTITUTION: 0.1,
  NET_SIDE_RESTITUTION: 0.25,
  STOPPED_SPEED: 0.05,
};

export const PLAYER = {
  RADIUS: 0.35,
  HEIGHT: 1.8,
  FOOT_AHEAD: 0.45, // where the kicking foot is, in front of the root
};

export const MOVE = {
  JOG: 3.5,
  SPRINT: 7.0,
  DRIBBLE_JOG: 4.5,
  DRIBBLE_SPRINT: 6.0,
  ACCEL: 14,
  DECEL: 18,
  TURN_RATE: 10, // rad/s
  TURN_RATE_BALL: 7.5,
  ACTION_SLOW: 0.3, // speed factor while kicking, passing or tackling
  STAMINA_DRAIN_TIME: 5,
  STAMINA_REFILL_TIME: 4,
  STAMINA_RESTART: 0.2, // after running empty, sprint again from this level
  INPUT_DEADZONE: 0.2,
  MIN_INPUT: 0.05, // stick input below this means stand still
  TURN_INPUT: 0.1, // turn and sprint only with at least this much input
  IDLE_SPEED: 0.3, // slower than this plays the idle animation
  KEEPER_JOG_SPEED: 0.4,
};

export const DRIBBLE = {
  CONTROL_RADIUS: 1.15,
  MAX_CONTROL_HEIGHT: 0.45,
  MAX_CONTROL_SPEED: 9,
  MIN_AHEAD: 0.6,
  MAX_AHEAD: 1.0,
  TARGET_AHEAD: 0.8,
  MAX_SIDE: 0.4,
  TOUCH_EXTRA: 1.1, // a touch sends the ball this much faster than the player
  CENTER_GAIN: 3, // lateral correction of a touch
  STILL_SPEED: 0.4,
  STILL_PULL: 2.5,
  LOSE_DISTANCE: 1.6,
  RECONTROL_COOLDOWN: 0.35,
  ANIM_SPEED_MIN: 0.3,
  STILL_BLEND: 6, // how quickly a standing player settles the ball
  TOUCH_SLACK: 0.3, // no new touch while the ball still runs this much faster than the player
  LOSE_HEIGHT_EXTRA: 0.3,
  KICK_IGNORE: 0.25, // the kicker does not block his own ball for this long
  BUMP_COOLDOWN: 0.1,
  AIM_INPUT_MIN: 0.2, // stick input needed to aim a shot or pass
};

export const SHOT = {
  CHARGE_TIME: 1.0,
  MIN_POWER: 8,
  MAX_POWER: 30,
  MIN_LIFT_DEG: 3,
  MAX_LIFT_DEG: 19,
  INPUT_AIM: 0.25, // how much the stick bends the shot away from the facing
  CURVE_SPIN: 9, // rad/s of side spin with Q / R
  REACH: 1.3, // ball must be this close to the foot at contact
  MAX_HEIGHT_AT_CONTACT: 0.7,
  TRAIL_SPEED: 20, // shot_trail effect above this speed
  GROUND_EFFECT_HEIGHT: 0.3, // grass_kick only for balls struck near the ground
};

export const PASS = {
  CONE_DEG: 45,
  MIN_SPEED: 7,
  MAX_SPEED: 18,
  NO_TARGET_SPEED: 12,
  DISTANCE_GAIN: 1.15,
  LEAD: 0.35, // seconds of teammate movement to lead the pass
  EXTRA_SPEED: 1.5, // so the pass still arrives with some pace
  MIN_DISTANCE: 1,
  DISTANCE_WEIGHT: 40, // pass target score: angle share + distance / this
};

export const TACKLE = {
  COOLDOWN: 1.0,
  RANGE: 1.8,
  REACH: 1.2,
  LUNGE: 1.0, // meters forward during the tackle
  POKE_SPEED: 6,
  VICTIM_COOLDOWN: 0.6, // the tackled player cannot take the ball back at once
};

export const KEEPER = {
  // index 0 = difficulty 1 (easy) ... index 4 = difficulty 5 (hard)
  REACTION: [0.35, 0.29, 0.235, 0.18, 0.12],
  AIM_ERROR: [1.3, 1.0, 0.7, 0.45, 0.25], // meters, random error of the dive spot
  LINE_OFFSET: 0.45, // stands this far in front of the goal line
  MOVE_SPEED: 3.2,
  SHOT_MIN_SPEED: 6,
  STAND_REACH: 0.75,
  STAND_HEIGHT: 2.3,
  ARM_REACH: 0.9,
  DIVE_MAX: 2.5,
  DIVE_START: 0.15,
  DIVE_END: 0.55,
  DIVE_HEIGHT: 1.9,
  CATCH_SPEED: 16, // slower shots are caught, harder ones parried
  PARRY_KEEP: 0.35,
  PARRY_SIDE: 3,
  PREDICT_TIME: 2.0,
  DIVE_REACH_SHARE: 0.6, // the arms cover this share of ARM_REACH, the slide the rest
  DIVE_BODY_BACK: 0.3, // a diving keeper still covers this much behind his root
  DIVE_BODY: 0.9, // body length beyond the arms while diving
  SAVE_PLANE: 0.5, // saves are checked this far in front of the keeper
  PARRY_UP_KEEP: 0.5,
  PARRY_UP: 1.5,
  HOLD_AHEAD: 0.45,
  HOLD_HEIGHT: 1.0,
  STEP_GAIN: 2, // how hard the keeper steps toward his spot
  MIN_BALL_DEPTH: 0.5,
};

export const CAMERA = {
  FOV: 55,
  NEAR: 0.1,
  FAR: 400,
  FOLLOW_BACK: 6,
  FOLLOW_UP: 3.5,
  LOOK_HEIGHT: 1.0,
  LOOK_AHEAD: 0.35, // share of the way toward the ball
  DAMP: 5,
  WALL_PAD: 0.4,
  OPEN_PAD_X: 6,
  OPEN_PAD_Z: 8,
  BROADCAST_SIDE: 16, // meters beyond the touchline
  BROADCAST_UP: 14,
  BROADCAST_DAMP: 3,
  PULL_RISE: 0.6, // the camera rises this much per meter it is pulled in
  BROADCAST_OUT: 2, // meters beyond the touchline
  BROADCAST_WIDTH_RISE: 0.15,
  BROADCAST_FOLLOW_Z: 0.85,
  BROADCAST_LOOK_X: 0.5,
};

export const RULES = {
  GOAL_PAUSE: 1.6, // seconds of celebration before play restarts
  OUT_PAUSE: 0.8,
};

export const LEVELS = {
  1: { time: 60, goals: 3, star2: 40, star3: 25, startZ: -4, kickoffX: 3, kickoffZ: -2, playerBehind: 1 },
  2: {
    gates: 8,
    gateWidth: 2.2,
    firstZ: -15,
    gapZ: 4.5,
    offsetX: 3.5,
    loseDistance: 3,
    timeLimit: 120,
    star2: 35,
    star3: 25,
    startBack: 6, // start this far before the first gate
    pastGate: 0.6, // respawn this far past the last gate
    ballAhead: 0.8,
  },
  3: { kicks: 5, spot: 11, star1: 3, star2: 4, star3: 5, kickTimeout: 4, restPause: 1.2, takeTime: 15, runUp: 2.2, offSpot: 0.5, stillSpeed: 0.3, savedWait: 0.8, settleTime: 0.6 },
};
