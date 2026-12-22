export interface MirroredVideoTrackHandle {
  track: MediaStreamTrack;
  dispose: () => void;
}

// 通过离屏 Canvas 对摄像头画面做水平镜像，仅在开启镜像时启用，关闭时直通原轨零开销
export function createMirroredVideoTrack(
  sourceTrack: MediaStreamTrack,
  frameRate: number,
): MirroredVideoTrackHandle {
  const settings = sourceTrack.getSettings();
  const canvas = document.createElement("canvas");
  canvas.width = settings.width || 1280;
  canvas.height = settings.height || 720;

  const ctx = canvas.getContext("2d");
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([sourceTrack]);
  void video.play().catch(() => {});

  const outputStream = canvas.captureStream(frameRate);
  const outputTrack = outputStream.getVideoTracks()[0];
  if (outputTrack && "contentHint" in outputTrack) {
    outputTrack.contentHint = "motion";
  }

  let disposed = false;
  let frameHandle: number | null = null;
  let usingVfc = false;

  const drawFrame = () => {
    if (disposed) return;
    if (ctx && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw > 0 && vh > 0 && (canvas.width !== vw || canvas.height !== vh)) {
        canvas.width = vw;
        canvas.height = vh;
      }
      if (canvas.width > 0 && canvas.height > 0) {
        ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
    }
    scheduleNext();
  };

  const scheduleNext = () => {
    if (disposed) return;
    if (typeof video.requestVideoFrameCallback === "function") {
      usingVfc = true;
      frameHandle = video.requestVideoFrameCallback(drawFrame);
    } else {
      usingVfc = false;
      frameHandle = window.requestAnimationFrame(drawFrame);
    }
  };

  scheduleNext();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (frameHandle !== null) {
      if (usingVfc && typeof video.cancelVideoFrameCallback === "function") {
        video.cancelVideoFrameCallback(frameHandle);
      } else {
        window.cancelAnimationFrame(frameHandle);
      }
      frameHandle = null;
    }
    outputTrack?.stop();
    video.pause();
    video.srcObject = null;
  };

  return { track: outputTrack ?? sourceTrack, dispose };
}
