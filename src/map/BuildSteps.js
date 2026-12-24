/**
 * 同一份生成步骤供离线检查和分帧启动使用。进度只在生成器给出的安全点切换，
 * 调用方始终拿到完整的空间索引和碰撞数据。
 */
export function finishBuild(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export async function finishBuildAsync(steps, yieldIfNeeded) {
  let step = steps.next();
  while (!step.done) {
    await yieldIfNeeded(step.value);
    step = steps.next();
  }
  return step.value;
}
