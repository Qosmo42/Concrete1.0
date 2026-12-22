// Camera rig. Claude Code owns the THREE.PerspectiveCamera and passes it to render(camera).
import { PerspectiveCamera, Vector3 } from "three";
import { STREET_WALL_MARGIN } from "../contracts/visual-api.js";
import { CAMERA } from "../game/config.js";
import { clamp, damp } from "./math.js";

export class CameraRig {
  constructor(aspect = 16 / 9) {
    this.camera = new PerspectiveCamera(CAMERA.FOV, aspect, CAMERA.NEAR, CAMERA.FAR);
    this.mode = "follow";
    this.pos = new Vector3(0, CAMERA.FOLLOW_UP, -CAMERA.FOLLOW_BACK);
    this.look = new Vector3();
    this.attack = 1; // +1: the human attacks toward +Z
    this.bounds = { x: 30, z: 40 };
    this.width = 34;
    this.snapNext = true;
  }

  configure({ length, width, street, attack = 1 }) {
    this.attack = attack;
    this.width = width;
    this.bounds = street
      ? { x: width / 2 + STREET_WALL_MARGIN - CAMERA.WALL_PAD, z: length / 2 + STREET_WALL_MARGIN - CAMERA.WALL_PAD }
      : { x: width / 2 + CAMERA.OPEN_PAD_X, z: length / 2 + CAMERA.OPEN_PAD_Z };
    this.snapNext = true;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  toggle() {
    this.mode = this.mode === "follow" ? "broadcast" : "follow";
  }

  // Ground directions for input: forward = away from the camera, right = screen right.
  basis() {
    const dx = this.look.x - this.pos.x;
    const dz = this.look.z - this.pos.z;
    const m = Math.hypot(dx, dz) || 1;
    const fx = dx / m;
    const fz = dz / m;
    return { fx, fz, rx: -fz, rz: fx };
  }

  update(dt, focus, ball) {
    const want = new Vector3();
    const look = new Vector3();
    if (this.mode === "follow") {
      want.set(focus.x, CAMERA.FOLLOW_UP, focus.z - this.attack * CAMERA.FOLLOW_BACK);
      look.set(
        focus.x + (ball.x - focus.x) * CAMERA.LOOK_AHEAD,
        CAMERA.LOOK_HEIGHT,
        focus.z + (ball.z - focus.z) * CAMERA.LOOK_AHEAD,
      );
      // Never leave the safe area (street walls, stands): pull in and rise instead.
      const cx = clamp(want.x, -this.bounds.x, this.bounds.x);
      const cz = clamp(want.z, -this.bounds.z, this.bounds.z);
      const pulled = Math.hypot(want.x - cx, want.z - cz);
      want.set(cx, want.y + pulled * CAMERA.PULL_RISE, cz);
    } else {
      want.set(this.width / 2 + CAMERA.BROADCAST_OUT, CAMERA.BROADCAST_UP + this.width * CAMERA.BROADCAST_WIDTH_RISE, ball.z * CAMERA.BROADCAST_FOLLOW_Z);
      look.set(ball.x * CAMERA.BROADCAST_LOOK_X, 0, ball.z);
    }
    const k = this.snapNext ? 1 : damp(this.mode === "follow" ? CAMERA.DAMP : CAMERA.BROADCAST_DAMP, dt);
    this.snapNext = false;
    this.pos.lerp(want, k);
    this.look.lerp(look, k);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }
}
