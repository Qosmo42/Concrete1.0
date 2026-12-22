// One running level: input, players, AI, ball physics, rules, events and visuals.
import { Vector3 } from "three";
import { ANIMATION_SPEC, DEFAULT_ITEMS } from "../contracts/visual-api.js";
import { Ball } from "../core/ball.js";
import { CameraRig } from "../core/camera.js";
import { createFixedStep } from "../core/loop.js";
import { clamp, createRng, lerp } from "../core/math.js";
import { createWorld } from "../core/world.js";
import { BALL, DRIBBLE, PASS, PLAYER, SHOT, TACKLE } from "./config.js";
import { Player } from "./player.js";

const R = BALL.RADIUS;
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const NO_HUD = new Proxy({}, { get: () => () => {} });

export async function createMatch({ visual, view, level, input, hud = NO_HUD, items = DEFAULT_ITEMS, seed = 7, aspect = 16 / 9 }) {
  const scene = view.scene;
  const env = await visual.loadEnvironment(scene, level.env);
  env.setWeather(level.weather);
  const world = createWorld(env, { street: level.env === "street" });
  const ball = new Ball();
  ball.rain = level.weather === "rain_night";
  const ballVis = await visual.createBall({ ballId: items.ball });
  scene.add(ballVis.object3d);
  const rig = new CameraRig(aspect);
  rig.configure({ length: world.length, width: world.width, street: world.street, attack: 1 });

  const rng = createRng(seed);
  const players = [];
  const props = [];
  const ais = [];
  const listeners = {};
  const timers = [];
  const kickIgnore = new Map();
  const rules = { dribble: true };
  let human = null;
  let owner = null;
  let lastTouch = null;
  let time = 0;
  let playStopped = false;
  let ended = false;
  let charge = null;
  let clockText = "";
  let disposed = false;

  const emit = (type, data = {}) => (listeners[type] || []).slice().forEach((fn) => fn(data));
  const footPos = (p) => new Vector3(p.pos.x + p.fx * PLAYER.FOOT_AHEAD, 0.05, p.pos.z + p.fz * PLAYER.FOOT_AHEAD);

  function loseBall(p) {
    if (!p || owner !== p) return;
    p.hasBall = false;
    owner = null;
    p.cooldowns.control = DRIBBLE.RECONTROL_COOLDOWN;
  }

  function syncPlayer(p, alpha) {
    const o = p.visual.object3d;
    o.position.set(lerp(p.prev.x, p.pos.x, alpha), 0, lerp(p.prev.z, p.pos.z, alpha));
    o.rotation.y = p.facing;
  }

  const ctx = {
    level,
    env,
    world,
    ball,
    rng,
    input,
    hud,
    visual,
    scene,
    rig,
    get time() {
      return time;
    },
    get human() {
      return human;
    },
    get owner() {
      return owner;
    },
    get players() {
      return players;
    },
    on(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    emit,
    after(seconds, fn) {
      timers.push({ at: time + seconds, fn });
    },
    async spawnPlayer({ team = "home", role = "field", x = 0, z = 0, facing = 0, kit, boots, name = "" } = {}) {
      const p = new Player({
        team,
        role,
        name,
        kit: kit ?? (team === "home" ? items.kit : "away_red"),
        boots: boots ?? (team === "home" ? items.boots : DEFAULT_ITEMS.boots),
      });
      p.place(x, z, facing);
      p.visual = await visual.createPlayer({ role, kit: p.kit, boots: p.boots });
      p.anim = { name: role === "keeper" ? "keeper_ready" : "idle", speed: 1 };
      p.visual.setAnimation(p.anim.name, { speed: 1 });
      scene.add(p.visual.object3d);
      syncPlayer(p, 1);
      players.push(p);
      return p;
    },
    async spawnProp(type, x, z, rotation = 0) {
      const prop = await visual.createProp(type, {});
      prop.object3d.position.set(x, 0, z);
      prop.object3d.rotation.y = rotation;
      scene.add(prop.object3d);
      props.push(prop);
      return prop;
    },
    setHuman(p) {
      if (human) human.controlled = false;
      human = p;
      if (p) p.controlled = true;
      rig.snapNext = true;
    },
    addAI(ai) {
      ais.push(ai);
      ai.keeper.aiControlled = true;
    },
    setRules(r) {
      Object.assign(rules, r);
    },
    resetBall(x, z) {
      if (owner) loseBall(owner);
      if (ball.held) ball.held.holding = false;
      ball.place(x, z);
      ballVis.object3d.position.copy(ball.pos);
      playStopped = false;
      lastTouch = null;
      charge = null;
    },
    touch(p) {
      lastTouch = p;
    },
    // Clock shown in the HUD and, in the stadium, on the scoreboard (once per second).
    setClock(home, away, seconds) {
      const s = seconds == null ? 0 : Math.max(0, Math.ceil(seconds));
      const txt = seconds == null ? "" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      const key = `${home}-${away}-${txt}`;
      if (key === clockText) return;
      clockText = key;
      env.setScoreboard(home, away, txt);
      hud.setClock(txt);
    },
    toast(text) {
      hud.toast(text);
    },
  };

  // ---------- human control ----------
  function controlHuman(dt, inp) {
    const h = human;
    if (!h) return;
    if (h.celebrating) {
      h.move(dt, { x: 0, z: 0 });
      return;
    }
    const b = rig.basis();
    const wx = b.rx * inp.x + b.fx * inp.y;
    const wz = b.rz * inp.x + b.fz * inp.y;
    if (input.consume("shootDown") && !h.busy()) charge = { t: 0, curve: 0 };
    if (charge) {
      charge.t = Math.min(SHOT.CHARGE_TIME, charge.t + dt);
      if (inp.curveLeft) charge.curve = 1;
      else if (inp.curveRight) charge.curve = -1;
    }
    if (input.consume("shootUp") && charge) {
      const c = charge;
      charge = null;
      startKick(h, SHOT.MIN_POWER + (SHOT.MAX_POWER - SHOT.MIN_POWER) * (c.t / SHOT.CHARGE_TIME), c.curve, wx, wz);
    }
    if (input.consume("pass")) startPass(h, wx, wz);
    if (input.consume("tackle")) tryTackle(h, TACKLE.COOLDOWN);
    if (input.consume("switch")) switchPlayer(true);
    h.move(dt, { x: wx, z: wz, sprint: inp.sprint });
  }

  function canStrike(p) {
    const foot = footPos(p);
    return !ball.held && hdist(ball.pos, foot) < SHOT.REACH && ball.pos.y < SHOT.MAX_HEIGHT_AT_CONTACT;
  }

  function afterStrike(p, speed, type) {
    loseBall(p);
    p.cooldowns.control = DRIBBLE.RECONTROL_COOLDOWN;
    kickIgnore.set(p, time + DRIBBLE.KICK_IGNORE);
    lastTouch = p;
    if (ball.pos.y < SHOT.GROUND_EFFECT_HEIGHT) visual.spawnEffect("grass_kick", footPos(p), {});
    if (speed > SHOT.TRAIL_SPEED) visual.spawnEffect("shot_trail", ball.pos.clone(), { follow: ballVis.object3d });
    emit("kick", { player: p, speed, type });
  }

  function startKick(p, power, curve, ax, az) {
    if (p.busy()) return;
    p.startAction("kick", {
      onContact: () => {
        if (!canStrike(p)) return;
        let dx = p.fx;
        let dz = p.fz;
        const am = Math.hypot(ax, az);
        if (am > DRIBBLE.AIM_INPUT_MIN) {
          dx += (ax / am) * SHOT.INPUT_AIM;
          dz += (az / am) * SHOT.INPUT_AIM;
          const m = Math.hypot(dx, dz);
          dx /= m;
          dz /= m;
        }
        const k = (power - SHOT.MIN_POWER) / (SHOT.MAX_POWER - SHOT.MIN_POWER);
        const lift = (lerp(SHOT.MIN_LIFT_DEG, SHOT.MAX_LIFT_DEG, k) * Math.PI) / 180;
        ball.vel.set(dx * Math.cos(lift) * power, Math.sin(lift) * power, dz * Math.cos(lift) * power);
        ball.spin.set(0, curve * SHOT.CURVE_SPIN, 0); // +Y spin bends the ball to the kicker's left
        ball.pos.y = Math.max(ball.pos.y, R);
        afterStrike(p, power, "shot");
      },
    });
  }

  function passTarget(p, dx, dz) {
    const half = ((PASS.CONE_DEG / 2) * Math.PI) / 180;
    let best = null;
    let score = Infinity;
    for (const m of players) {
      if (m === p || m.team !== p.team || m.role === "keeper") continue;
      const vx = m.pos.x - p.pos.x;
      const vz = m.pos.z - p.pos.z;
      const d = Math.hypot(vx, vz);
      if (d < PASS.MIN_DISTANCE) continue;
      const ang = Math.acos(clamp((vx * dx + vz * dz) / d, -1, 1));
      if (ang > half) continue;
      const s = ang / half + d / PASS.DISTANCE_WEIGHT;
      if (s < score) {
        score = s;
        best = m;
      }
    }
    return best;
  }

  function startPass(p, ax, az) {
    if (p.busy()) return;
    p.startAction("pass", {
      onContact: () => {
        if (!canStrike(p)) return;
        const am = Math.hypot(ax, az);
        let dx = am > DRIBBLE.AIM_INPUT_MIN ? ax / am : p.fx;
        let dz = am > DRIBBLE.AIM_INPUT_MIN ? az / am : p.fz;
        let speed = PASS.NO_TARGET_SPEED;
        const mate = passTarget(p, dx, dz);
        if (mate) {
          const tx = mate.pos.x + mate.vel.x * PASS.LEAD - ball.pos.x;
          const tz = mate.pos.z + mate.vel.z * PASS.LEAD - ball.pos.z;
          const d = Math.hypot(tx, tz) || 1;
          dx = tx / d;
          dz = tz / d;
          speed = clamp(Math.sqrt(2 * BALL.ROLL_DECEL * d) * PASS.DISTANCE_GAIN + PASS.EXTRA_SPEED, PASS.MIN_SPEED, PASS.MAX_SPEED);
        }
        ball.vel.set(dx * speed, 0, dz * speed);
        ball.spin.set(0, 0, 0);
        afterStrike(p, speed, "pass");
        if (mate) emit("pass", { from: p, to: mate });
      },
    });
  }

  function tryTackle(p, cooldown) {
    if (p.busy() || p.cooldowns.tackle > 0) return false;
    if (!owner || owner.team === p.team) return false; // only when defending
    if (hdist(owner.pos, p.pos) > TACKLE.RANGE) return false;
    p.facing = Math.atan2(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
    p.cooldowns.tackle = cooldown;
    p.startAction("tackle", {
      lunge: TACKLE.LUNGE,
      onContact: () => {
        const foot = footPos(p);
        if (!ball.held && hdist(ball.pos, foot) < TACKLE.REACH) {
          const victim = owner;
          if (victim) {
            loseBall(victim);
            victim.cooldowns.control = TACKLE.VICTIM_COOLDOWN;
          }
          ball.vel.set(p.fx * TACKLE.POKE_SPEED, 0, p.fz * TACKLE.POKE_SPEED);
          lastTouch = p;
          visual.spawnEffect("grass_kick", foot, {});
          emit("tackle", { player: p, won: true });
        } else emit("tackle", { player: p, won: false });
      },
    });
    return true;
  }

  // Team levels: switch to the teammate nearest the ball (Tab forces it).
  function switchPlayer(force) {
    if (!human) return;
    const mates = players.filter((m) => m.team === human.team && m.role !== "keeper" && !m.aiLocked);
    if (mates.length < 2) return;
    const near = mates.filter((m) => !force || m !== human).sort((a, b) => hdist(a.pos, ball.pos) - hdist(b.pos, ball.pos))[0];
    if (near && near !== human) ctx.setHuman(near);
  }

  // ---------- possession and dribbling ----------
  function dribble(p, dt) {
    const fx = p.fx;
    const fz = p.fz;
    const lx = fz;
    const lz = -fx; // the player's left
    const rx = ball.pos.x - p.pos.x;
    const rz = ball.pos.z - p.pos.z;
    const ahead = rx * fx + rz * fz;
    const side = rx * lx + rz * lz;
    const sp = p.speed();
    if (sp < DRIBBLE.STILL_SPEED) {
      // Standing: keep the ball under control just in front.
      const k = Math.min(1, DRIBBLE.STILL_BLEND * dt);
      const tx = (p.pos.x + fx * DRIBBLE.TARGET_AHEAD - ball.pos.x) * DRIBBLE.STILL_PULL;
      const tz = (p.pos.z + fz * DRIBBLE.TARGET_AHEAD - ball.pos.z) * DRIBBLE.STILL_PULL;
      ball.vel.x += (tx - ball.vel.x) * k;
      ball.vel.z += (tz - ball.vel.z) * k;
      return;
    }
    const along = ball.vel.x * fx + ball.vel.z * fz;
    if ((ahead < DRIBBLE.MIN_AHEAD || Math.abs(side) > DRIBBLE.MAX_SIDE) && along < sp + DRIBBLE.TOUCH_SLACK) {
      // A small touch: the ball runs 0.6-1.0 m ahead and the player catches up.
      const v = sp + DRIBBLE.TOUCH_EXTRA;
      ball.vel.x = fx * v - lx * side * DRIBBLE.CENTER_GAIN;
      ball.vel.z = fz * v - lz * side * DRIBBLE.CENTER_GAIN;
      if (ball.pos.y < R + 0.01) ball.vel.y = 0;
    }
  }

  function updatePossession(dt) {
    if (ball.held) {
      if (owner) loseBall(owner);
      return;
    }
    if (owner && (hdist(owner.pos, ball.pos) > DRIBBLE.LOSE_DISTANCE || ball.pos.y > DRIBBLE.MAX_CONTROL_HEIGHT + DRIBBLE.LOSE_HEIGHT_EXTRA)) loseBall(owner);
    if (!owner && rules.dribble && !playStopped) {
      let best = null;
      let bd = Infinity;
      for (const p of players) {
        if (p.role === "keeper" || p.cooldowns.control > 0 || p.busy() || p.celebrating) continue;
        if (ball.pos.y > DRIBBLE.MAX_CONTROL_HEIGHT) continue;
        const d = hdist(p.pos, ball.pos);
        if (d > DRIBBLE.CONTROL_RADIUS) continue;
        if (Math.hypot(ball.vel.x - p.vel.x, ball.vel.z - p.vel.z) > DRIBBLE.MAX_CONTROL_SPEED) continue;
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best) {
        owner = best;
        best.hasBall = true;
        lastTouch = best;
        emit("control", { player: best });
      }
    }
    if (owner && !owner.busy()) dribble(owner, dt);
  }

  // ---------- events and rules ----------
  function handleBallEvents() {
    for (const ev of ball.events) {
      if (ev.type === "player") {
        lastTouch = ev.player;
        if (ev.player.role !== "keeper") ev.player.cooldowns.control = Math.max(ev.player.cooldowns.control, DRIBBLE.BUMP_COOLDOWN);
      }
      emit("ball:" + ev.type, ev);
    }
    ball.events.length = 0;
  }

  function onGoal(goal) {
    const scorer = lastTouch;
    emit("goal", { side: goal.side, goal, scorer });
    visual.spawnEffect("net_ripple", ball.pos.clone(), { side: goal.side });
    env.playGoalReaction(goal.side);
    if (level.env === "stadium") visual.spawnEffect("goal_confetti", new Vector3(goal.center.x, goal.height / 2, goal.center.z), { side: goal.side });
    if (scorer && scorer.role !== "keeper") {
      scorer.celebrating = true;
      ctx.after(ANIMATION_SPEC.celebrate.duration, () => {
        scorer.celebrating = false;
      });
    }
  }

  function step(dt) {
    if (ended || disposed) return;
    time += dt;
    for (let i = timers.length - 1; i >= 0; i--) {
      if (time >= timers[i].at) {
        const t = timers.splice(i, 1)[0];
        t.fn();
      }
    }
    const inp = input.read();
    if (input.consume("camera")) rig.toggle();
    controlHuman(dt, inp);
    for (const ai of ais) ai.update(dt, ctx);
    for (const p of players) if (p !== human && !p.aiControlled) p.move(dt, { x: 0, z: 0 });
    updatePossession(dt);

    ball.integrate(dt);
    const ignore = new Set();
    if (owner) ignore.add(owner);
    if (ball.held) ignore.add(ball.held);
    for (const [p, until] of kickIgnore) {
      if (time < until) ignore.add(p);
      else kickIgnore.delete(p);
    }
    world.collide(ball, players, ignore, dt);
    ballVis.setSpin(ball.spin.x, ball.spin.y, ball.spin.z);
    handleBallEvents();

    if (!playStopped) {
      const g = world.goalScored(ball);
      if (g) {
        playStopped = true;
        onGoal(g);
      } else if (world.isOut(ball)) {
        playStopped = true;
        emit("out", { pos: ball.pos.clone() });
      }
    }
    level.update(dt);
    const r = level.result();
    if (r.done && !ended) {
      ended = true;
      charge = null;
      emit("end", r);
    }
  }

  const fixed = createFixedStep({ update: step });

  function render(frameDt, alpha) {
    if (disposed) return;
    for (const p of players) {
      syncPlayer(p, alpha);
      const a = p.pickAnimation();
      if (a.name !== p.anim.name || Math.abs(a.speed - p.anim.speed) > 0.12) {
        p.visual.setAnimation(a.name, { speed: a.speed });
        p.anim = a;
      }
      p.visual.update(frameDt);
    }
    ballVis.object3d.position.lerpVectors(ball.prev, ball.pos, alpha);
    ballVis.update(frameDt);
    env.update(frameDt);
    const focus = human ? human.visual.object3d.position : ballVis.object3d.position;
    rig.update(frameDt, focus, ballVis.object3d.position);
    view.render(rig.camera);
    hud.setPower(charge ? charge.t / SHOT.CHARGE_TIME : 0, charge ? charge.curve : 0);
    hud.setStamina(human ? human.stamina : 1);
  }

  await level.setup(ctx);

  return {
    ctx,
    fixed,
    step,
    render,
    get ended() {
      return ended;
    },
    on: ctx.on,
    state() {
      return {
        time,
        ended,
        result: level.result(),
        ball: { x: ball.pos.x, y: ball.pos.y, z: ball.pos.z, vx: ball.vel.x, vy: ball.vel.y, vz: ball.vel.z, held: !!ball.held },
        human: human && { x: human.pos.x, z: human.pos.z, facing: human.facing, stamina: human.stamina, hasBall: human.hasBall, anim: human.anim.name },
        owner: owner ? owner.id : null,
        players: players.map((p) => ({ id: p.id, team: p.team, role: p.role, x: p.pos.x, z: p.pos.z, anim: p.anim.name })),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      env.dispose();
      for (const p of players) p.visual.dispose();
      ballVis.dispose();
      for (const pr of props) pr.dispose();
      for (const k in listeners) delete listeners[k];
    },
  };
}
