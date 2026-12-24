import { Group, Vector3, MathUtils } from './vendor/three/three.module.js';
import { fourBarSolver } from './four-bar.mjs';
import { poseFor } from './pose.mjs';

const vector = (v) => v ? new Vector3(v.x, v.y, v.z) : new Vector3();

// Each transform maps rest-world coordinates to its parent's rest frame.
// T(p) R T(-p) keeps the pivot fixed. An orbit applies just the displacement
// of a point on that circle, keeping a parallel coupler's orientation fixed.
function makeTransform(motion, effect, parent, solve) {
  const axis = vector(effect.axis ?? motion.axis).normalize();
  const pivot = vector(effect.pivot ?? motion.pivot);
  const offset = vector(effect.point).sub(pivot);
  const node = new Group();
  node.name = `motion:${motion.id}:${effect.type}`;
  parent.add(node);
  return {
    node,
    set(value) {
      const delta = (value - (motion.rest ?? 0)) * (effect.scale ?? 1);
      if (effect.type === 'translate') {
        node.position.copy(axis).multiplyScalar(delta);
        return;
      }
      const linked = effect.type === 'rocker' || effect.type === 'coupler' ? solve(value) : null;
      const angle = linked ? linked[effect.type] : motion.unit === 'rad' ? delta : MathUtils.degToRad(delta);
      if (effect.type === 'orbit') {
        node.position.copy(offset).applyAxisAngle(axis, angle).sub(offset);
      } else {
        node.quaternion.setFromAxisAngle(axis, angle);
        node.position.copy(pivot).applyQuaternion(node.quaternion).negate().add(pivot);
        if (effect.type === 'coupler') {
          const [x,y,z] = linked.shift;
          node.position.x += x; node.position.y += y; node.position.z += z;
        }
      }
    },
  };
}

// Overlapping target lists are ordered outermost -> innermost. Share nodes
// for identical chains so dragging one joint never rebuilds any meshes.
export function buildRig(model, root = new Group()) {
  const parents = new Map(model.parts.map(({ id }) => [id, root]));
  const drivers = new Map();
  for (const motion of model.motions || []) {
    const transforms = [];
    drivers.set(motion.id, transforms);
    const effects = [motion, ...(motion.followers || [])];
    let solve;
    if (motion.fourBar) {
      const { inputPin, outputPivot, couplerIds, rockerIds } = motion.fourBar;
      const evaluate = fourBarSolver(motion);
      let lastValue, lastPose;
      solve = value => {
        if (value !== lastValue) { lastPose = evaluate(value); lastValue = value; }
        return lastPose;
      };
      effects.push({ type:'coupler', pivot:inputPin, partIds:couplerIds }, { type:'rocker', pivot:outputPivot, partIds:rockerIds });
    }
    for (const effect of effects) {
      const branches = new Map();
      for (const id of new Set(effect.partIds ?? [effect.partId])) {
        const parent = parents.get(id);
        if (!branches.has(parent)) {
          const transform = makeTransform(motion, effect, parent, solve);
          transforms.push(transform);
          branches.set(parent, transform.node);
        }
        parents.set(id, branches.get(parent));
      }
    }
  }
  function set(id, value) {
    for (const transform of drivers.get(id) || []) transform.set(value);
  }
  function pose(values) {
    for (const [id, value] of Object.entries(poseFor(model, values))) set(id, value);
  }
  pose();
  return { root, parents, set, pose };
}
