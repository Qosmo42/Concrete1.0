import React, { useEffect, useRef } from 'react';
import Hls from 'hls.js';

export function Player({ src, title }) {
  const ref = useRef(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || !src) return;
    let hls;
    video.muted = true;
    if (/\.m3u8/i.test(src) && Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: true });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
    } else {
      video.src = src;
      video.play().catch(() => {});
    }
    return () => {
      if (hls) hls.destroy();
      video.removeAttribute('src');
    };
  }, [src]);
  return (
    <div className="stage">
      <video ref={ref} controls playsInline autoPlay muted />
      <div className="stage-meta">
        <strong>{title || 'Select a film'}</strong>
        <span>Cinema stage · category select</span>
      </div>
    </div>
  );
}
