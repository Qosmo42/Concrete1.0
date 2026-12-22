export interface MixedAudioTrackHandle {
  track: MediaStreamTrack;
  dispose: () => void;
}

// 在用户点击手势内预先创建并唤醒 AudioContext，避免 Safari 经由系统共享弹窗异步返回后上下文被挂起
export function createUnlockedAudioContext(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  try {
    const ctx = new AudioContext({ sampleRate: 48_000 });
    void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// 使用 Web Audio 将多路音频（如电脑系统声音 + 麦克风）实时混为单条 48kHz 立体声轨
export function createMixedAudioTrack(
  tracks: MediaStreamTrack[],
  existingContext?: AudioContext | null,
): MixedAudioTrackHandle {
  const ctx = existingContext ?? new AudioContext({ sampleRate: 48_000 });
  void ctx.resume().catch(() => {});

  const destination = ctx.createMediaStreamDestination();
  destination.channelCount = 2;

  const sources: MediaStreamAudioSourceNode[] = [];
  for (const track of tracks) {
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    source.connect(destination);
    sources.push(source);
  }

  const outputTrack = destination.stream.getAudioTracks()[0];
  let disposed = false;

  const onStateChange = () => {
    if (!disposed && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  };
  ctx.addEventListener("statechange", onStateChange);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    ctx.removeEventListener("statechange", onStateChange);
    for (const source of sources) {
      try {
        source.disconnect();
      } catch {}
    }
    outputTrack?.stop();
    void ctx.close().catch(() => {});
  };

  return { track: outputTrack ?? tracks[0], dispose };
}
