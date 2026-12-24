// 一次开跑对应一次新手参与。只有完赛才推进水上悬赏。重生和切换观战都不是新一局。
export function rushParticipation(onStart, onFinish) {
  let racing = false;
  function reset() {
    racing = false;
  }
  function observe({ phase } = {}) {
    if (phase === 'running') {
      if (!racing) {
        racing = true;
        onStart();
      }
    } else if (phase === 'finished') {
      if (!racing) return;
      reset();
      onFinish();
    } else if (
      phase === 'idle' ||
      phase === 'eliminated' ||
      phase === 'spectating' ||
      phase === 'flyover' ||
      phase === 'countdown'
    ) {
      reset();
    }
  }
  return { observe, reset };
}
