// Shared by the viewer, the CLI and the server. A saved pose takes precedence
// over the step preset, which takes precedence over the initial joint value.
export function poseFor(model, overrides = {}) {
  return Object.fromEntries((model.motions || []).map(({ id, range: [min, max], initial }) => {
    const value = Number.isFinite(overrides?.[id]) ? overrides[id] : (initial ?? 0);
    return [id, Math.min(max, Math.max(min, value))];
  }));
}

export function stepState(model, index, previous = {}) {
  const step = model.steps?.[index] || {};
  const motionValues = { ...previous.motionValues, ...step.motionValues };
  if (step.motion) motionValues[step.motion.id] = step.motion.value;
  return {
    ...previous, currentStepIndex: index,
    hiddenPartIds: step.hide || [], transparentPartIds: step.transparent || [],
    motionValues: poseFor(model, motionValues),
    camera: step.camera ? { ...step.camera, zoom: 1 } : step.fit ? null : previous.camera ?? null,
  };
}
