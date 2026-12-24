import { fourBarSolver } from '../public/four-bar.mjs';

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COLOR_PATTERN = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const TYPES = new Set(['box', 'cylinder', 'cone', 'sphere', 'profileExtrusion']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validVector(value) {
  return isRecord(value) && ['x', 'y', 'z'].every((key) => isFiniteNumber(value[key]));
}

function validPoint2(value) {
  return Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber);
}

function polygonArea(points) {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    area += current[0] * next[1] - next[0] * current[1];
  }
  return Math.abs(area) / 2;
}

function validatePolygon(points, label, errors) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 2000 || !points.every(validPoint2)) {
    errors.push(`${label} must contain 3 to 2000 [x, y] points.`);
    return false;
  }
  if (polygonArea(points) < 1e-8) {
    errors.push(`${label} must enclose a non-zero area.`);
    return false;
  }
  return true;
}

export function validateModel(model) {
  const errors = [];
  const warnings = [];

  if (!isRecord(model)) return { valid: false, errors: ['The model must be a JSON object.'], warnings };
  if (model.schemaVersion !== 1) errors.push('schemaVersion must be 1.');
  if (typeof model.title !== 'string' || !model.title.trim()) errors.push('title must be a non-empty string.');
  if (model.units !== 'mm') errors.push('units must be "mm" in V1.');
  if (model.upAxis !== 'z') errors.push('upAxis must be "z" in V1.');
  if (!Array.isArray(model.parts) || model.parts.length < 1 || model.parts.length > 250) {
    errors.push('parts must contain between 1 and 250 objects.');
  }

  const parts = Array.isArray(model.parts) ? model.parts : [];
  const partIds = new Set();
  for (const [index, part] of parts.entries()) {
    const label = `parts[${index}]`;
    if (!isRecord(part)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    if (typeof part.id !== 'string' || !ID_PATTERN.test(part.id)) {
      errors.push(`${label}.id must use lowercase letters, digits, and hyphens.`);
    } else if (partIds.has(part.id)) {
      errors.push(`${label}.id duplicates "${part.id}".`);
    } else {
      partIds.add(part.id);
    }
    if (typeof part.name !== 'string' || !part.name.trim()) errors.push(`${label}.name must be a non-empty string.`);
    if (!TYPES.has(part.type)) errors.push(`${label}.type must be one of ${[...TYPES].join(', ')}.`);
    if (part.position !== undefined && !validVector(part.position)) errors.push(`${label}.position must contain finite x, y, and z values.`);
    if (part.rotation !== undefined && !validVector(part.rotation)) errors.push(`${label}.rotation must contain finite x, y, and z degree values.`);
    if (part.color !== undefined && (typeof part.color !== 'string' || !COLOR_PATTERN.test(part.color))) errors.push(`${label}.color must be a hex color.`);
    if (part.opacity !== undefined && (!isFiniteNumber(part.opacity) || part.opacity < 0.08 || part.opacity > 1)) errors.push(`${label}.opacity must be between 0.08 and 1.`);

    const g = part.geometry;
    if (!isRecord(g)) {
      errors.push(`${label}.geometry must be an object.`);
      continue;
    }
    const positive = (value) => isFiniteNumber(value) && value > 0 && value <= 1e7;
    if (part.type === 'box') {
      if (!isRecord(g.dimensions) || !['x', 'y', 'z'].every((axis) => positive(g.dimensions[axis]))) {
        errors.push(`${label}.geometry.dimensions must contain positive x, y, and z lengths.`);
      }
    } else if (part.type === 'cylinder') {
      if (!positive(g.radius) || !positive(g.height)) errors.push(`${label} cylinder needs positive radius and height.`);
    } else if (part.type === 'cone') {
      const top = g.radiusTop ?? 0;
      const bottom = g.radiusBottom ?? 0;
      if (!isFiniteNumber(top) || !isFiniteNumber(bottom) || top < 0 || bottom < 0 || top > 1e7 || bottom > 1e7 || top + bottom <= 0 || !positive(g.height)) {
        errors.push(`${label} cone needs a positive height and at least one positive end radius.`);
      }
    } else if (part.type === 'sphere') {
      if (!positive(g.radius)) errors.push(`${label} sphere needs a positive radius.`);
    } else if (part.type === 'profileExtrusion') {
      if (g.smooth !== undefined && typeof g.smooth !== 'boolean') errors.push(`${label}.geometry.smooth must be boolean.`);
      validatePolygon(g.outline, `${label}.geometry.outline`, errors);
      if (!positive(g.depth)) errors.push(`${label}.geometry.depth must be positive.`);
      if (g.holes !== undefined) {
        if (!Array.isArray(g.holes) || g.holes.length > 100) {
          errors.push(`${label}.geometry.holes must be an array with at most 100 loops.`);
        } else {
          g.holes.forEach((hole, holeIndex) => validatePolygon(hole, `${label}.geometry.holes[${holeIndex}]`, errors));
        }
      }
    }
  }

  const motions = Array.isArray(model.motions) ? model.motions : [];
  if (model.motions !== undefined && (!Array.isArray(model.motions) || motions.length > 100)) errors.push('motions must be an array with at most 100 entries.');
  const motionIds = new Set();
  const ranges = new Map();
  const validAxis = (axis) => validVector(axis) && Math.hypot(axis.x, axis.y, axis.z) > 1e-8;
  function checkPose(values, label) {
    if (!isRecord(values)) { errors.push(`${label} must map motion IDs to values.`); return; }
    for (const [id, value] of Object.entries(values)) {
      const range = ranges.get(id);
      if (!range || !isFiniteNumber(value) || value < range[0] || value > range[1]) errors.push(`${label}.${id} needs a known motion and an in-range value.`);
    }
  }
  for (const [index, motion] of motions.entries()) {
    const label = `motions[${index}]`;
    if (!isRecord(motion)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    if (typeof motion.id !== 'string' || !ID_PATTERN.test(motion.id) || motionIds.has(motion.id)) errors.push(`${label}.id must be unique and use lowercase letters, digits, and hyphens.`);
    motionIds.add(motion.id);
    if (Array.isArray(motion.range)) ranges.set(motion.id, motion.range);
    if (motion.scale !== undefined && (!isFiniteNumber(motion.scale) || motion.scale === 0)) errors.push(`${label}.scale must be finite and non-zero.`);
    if (motion.rest !== undefined && !isFiniteNumber(motion.rest)) errors.push(`${label}.rest must be finite.`);
    if (motion.name !== undefined && typeof motion.name !== 'string') errors.push(`${label}.name must be a string.`);
    if (motion.type !== 'rotate' && motion.type !== 'translate') errors.push(`${label}.type must be rotate or translate.`);
    const targets = motion.partIds ?? (typeof motion.partId === 'string' ? [motion.partId] : []);
    if (!Array.isArray(targets) || targets.length < 1 || !targets.every((id) => typeof id === 'string' && partIds.has(id))) errors.push(`${label}.partIds must reference one or more existing parts.`);
    if (!validAxis(motion.axis)) errors.push(`${label}.axis must be a non-zero finite vector.`);
    const assigned = new Set(Array.isArray(targets) ? targets : []);
    if (motion.followers !== undefined) {
      if (!Array.isArray(motion.followers) || motion.followers.length > 100) {
        errors.push(`${label}.followers must contain at most 100 groups.`);
      } else {
        motion.followers.forEach((f, n) => {
          const key = `${label}.followers[${n}]`;
          if (!isRecord(f)) { errors.push(`${key} must be an object.`); return; }
          if (!['rotate', 'translate', 'orbit'].includes(f.type)) errors.push(`${key}.type must be rotate, translate or orbit.`);
          if (!Array.isArray(f.partIds) || !f.partIds.length) errors.push(`${key}.partIds must contain existing parts.`);
          else for (const id of f.partIds) {
            if (!partIds.has(id) || assigned.has(id)) errors.push(`${key}.partIds has an unknown or already driven part: ${id}.`);
            assigned.add(id);
          }
          if (f.axis !== undefined && !validAxis(f.axis)) errors.push(`${key}.axis needs a non-zero vector.`);
          if (f.scale !== undefined && !isFiniteNumber(f.scale)) errors.push(`${key}.scale must be finite.`);
          if (f.pivot !== undefined && !validVector(f.pivot)) errors.push(`${key}.pivot needs a finite vector.`);
          if (f.type === 'orbit' && !validVector(f.point)) errors.push(`${key}.point needs the rest position of a pin.`);
        });
      }
    }
    if (motion.fourBar !== undefined) {
      const bar = motion.fourBar;
      if (!isRecord(bar) || motion.type !== 'rotate' || ![motion.pivot,bar.inputPin,bar.outputPin,bar.outputPivot].every(validVector)) {
        errors.push(`${label}.fourBar needs a rotate motion with pivot, inputPin, outputPin and outputPivot.`);
      } else {
        for (const key of ['couplerIds', 'rockerIds']) {
          if (!Array.isArray(bar[key]) || !bar[key].length) errors.push(`${label}.fourBar.${key} needs at least one part.`);
          else for (const id of bar[key]) {
            if (!partIds.has(id) || assigned.has(id)) errors.push(`${label}.fourBar.${key} unknown or already driven part: ${id}.`);
            assigned.add(id);
          }
        }
        if (validAxis(motion.axis) && Array.isArray(motion.range) && motion.range.length === 2 && motion.range.every(isFiniteNumber)) {
          try { fourBarSolver(motion); } catch (error) { errors.push(`${label}.fourBar: ${error.message}`); }
        }
      }
    }
    if (motion.type === 'rotate' && motion.pivot !== undefined && !validVector(motion.pivot)) errors.push(`${label}.pivot must contain finite x, y, and z values.`);
    if (!Array.isArray(motion.range) || motion.range.length !== 2 || !motion.range.every(isFiniteNumber) || motion.range[0] > motion.range[1]) errors.push(`${label}.range must be [minimum, maximum].`);
    if (motion.initial !== undefined && (!isFiniteNumber(motion.initial) || !Array.isArray(motion.range) || motion.initial < motion.range[0] || motion.initial > motion.range[1])) errors.push(`${label}.initial must be inside motion.range.`);
  }

  const steps = Array.isArray(model.steps) ? model.steps : [];
  if (model.steps !== undefined && (!Array.isArray(model.steps) || steps.length > 40)) errors.push('steps must be an array with at most 40 entries.');
  const stepIds = new Set();
  for (const [index, step] of steps.entries()) {
    const label = `steps[${index}]`;
    if (!isRecord(step)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    if (typeof step.id !== 'string' || !ID_PATTERN.test(step.id) || stepIds.has(step.id)) errors.push(`${label}.id must be unique and use lowercase letters, digits, and hyphens.`);
    stepIds.add(step.id);
    if (typeof step.title !== 'string' || !step.title.trim()) errors.push(`${label}.title must be a non-empty string.`);
    if (typeof step.text !== 'string') errors.push(`${label}.text must be a string.`);
    for (const key of ['highlight', 'hide', 'transparent']) {
      if (step[key] !== undefined && (!Array.isArray(step[key]) || !step[key].every((id) => typeof id === 'string' && partIds.has(id)))) errors.push(`${label}.${key} must contain existing part IDs.`);
    }
    if (step.camera !== undefined && (!isRecord(step.camera) || !validVector(step.camera.position) || !validVector(step.camera.target))) errors.push(`${label}.camera needs finite position and target vectors.`);
    if (step.motion !== undefined && step.motionValues !== undefined) errors.push(`${label} must not mix motion and motionValues.`);
    if (step.motionValues !== undefined) checkPose(step.motionValues, `${label}.motionValues`);
    if (step.fit !== undefined) {
      const fit = step.fit;
      if (!isRecord(fit) || step.camera !== undefined) errors.push(`${label}.fit needs an object instead of a fixed camera.`);
      else {
        if (fit.direction !== undefined && !validAxis(fit.direction)) errors.push(`${label}.fit.direction needs a non-zero vector.`);
        if (fit.padding !== undefined && (!isFiniteNumber(fit.padding) || fit.padding < 1 || fit.padding > 10)) errors.push(`${label}.fit.padding must be 1 to 10.`);
        if (fit.partIds !== undefined && (!Array.isArray(fit.partIds) || !fit.partIds.length || !fit.partIds.every((id) => partIds.has(id)))) errors.push(`${label}.fit.partIds must contain existing parts.`);
        if (fit.poses !== undefined) {
          if (!Array.isArray(fit.poses) || fit.poses.length > 12) errors.push(`${label}.fit.poses must be an array with at most 12 poses.`);
          else fit.poses.forEach((pose, n) => checkPose(pose, `${label}.fit.poses[${n}]`));
        }
      }
    }
    if (step.motion !== undefined && (!isRecord(step.motion) || !motionIds.has(step.motion.id) || !isFiniteNumber(step.motion.value))) errors.push(`${label}.motion must reference a motion and provide a finite value.`);
  }

  if (!steps.length) warnings.push('No presentation steps were supplied. The model can still be inspected.');
  if (model.assumptions !== undefined && (!Array.isArray(model.assumptions) || !model.assumptions.every((item) => typeof item === 'string'))) errors.push('assumptions must be an array of strings.');
  if (model.description !== undefined && typeof model.description !== 'string') errors.push('description must be a string.');

  return { valid: errors.length === 0, errors, warnings };
}

export function validateProjectId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id) && id.length <= 64;
}
