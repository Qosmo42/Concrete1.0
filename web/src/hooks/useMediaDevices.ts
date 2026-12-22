import { useCallback, useEffect, useState } from "react";
import { listMediaDevices, type MediaDevicesSnapshot } from "@/services/media";
import { readStorage, writeStorage } from "@/utils/storage";

const VIDEO_ID_KEY = "cast-video-device-id";
const AUDIO_ID_KEY = "cast-audio-device-id";

function pickDeviceId(list: MediaDeviceInfo[], preferredId: string): string {
  if (preferredId && list.some((d) => d.deviceId === preferredId)) {
    return preferredId;
  }
  return list[0]?.deviceId ?? "";
}

// 仅在只读枚举设备；权限弹窗推迟到用户打开设置预览或发起投屏时触发
export function useMediaDevices() {
  const [devices, setDevices] = useState<MediaDevicesSnapshot>({
    cameras: [],
    microphones: [],
  });
  const [videoDeviceId, setVideoDeviceIdState] = useState(
    () => readStorage(VIDEO_ID_KEY) ?? "",
  );
  const [audioDeviceId, setAudioDeviceIdState] = useState(
    () => readStorage(AUDIO_ID_KEY) ?? "",
  );

  const setVideoDeviceId = useCallback((id: string) => {
    setVideoDeviceIdState(id);
    writeStorage(VIDEO_ID_KEY, id);
  }, []);

  const setAudioDeviceId = useCallback((id: string) => {
    setAudioDeviceIdState(id);
    writeStorage(AUDIO_ID_KEY, id);
  }, []);

  const applySnapshot = useCallback((snapshot: MediaDevicesSnapshot) => {
    setDevices(snapshot);
    const savedVideoId = readStorage(VIDEO_ID_KEY) ?? "";
    setVideoDeviceIdState((prev) => pickDeviceId(snapshot.cameras, prev || savedVideoId));
    const savedAudioId = readStorage(AUDIO_ID_KEY) ?? "";
    setAudioDeviceIdState((prev) =>
      pickDeviceId(snapshot.microphones, prev || savedAudioId),
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      const snapshot = await listMediaDevices();
      applySnapshot(snapshot);
    } catch {}
  }, [applySnapshot]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const initial = await listMediaDevices();
        if (active) applySnapshot(initial);
      } catch {}
    };
    void init();

    const mediaDevices = navigator.mediaDevices;
    const onDeviceChange = () => {
      void refresh();
    };
    mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      active = false;
      mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
    };
  }, [applySnapshot, refresh]);

  return {
    devices,
    videoDeviceId,
    setVideoDeviceId,
    audioDeviceId,
    setAudioDeviceId,
    refreshDevices: refresh,
  };
}
