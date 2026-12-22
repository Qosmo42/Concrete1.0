import { useCallback } from "react";
import { ModalDialog } from "@/components/common/ModalDialog";
import { CameraPreview } from "@/components/send/CameraPreview";
import { MicLevelMeter } from "@/components/send/MicLevelMeter";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MediaDevicesSnapshot } from "@/services/media";
import type { QualityPreset } from "@/types/cast";

interface SenderSettingsDialogProps {
  open: boolean;
  onClose: () => void;
  quality: QualityPreset;
  devices: MediaDevicesSnapshot;
  videoDeviceId: string;
  audioDeviceId: string;
  cameraMirrored: boolean;
  onQualityChange: (value: QualityPreset) => void;
  onVideoDeviceChange: (value: string) => void;
  onAudioDeviceChange: (value: string) => void;
  onToggleCameraMirrored: () => void;
  onRefreshDevices: () => Promise<void>;
}

export function SenderSettingsDialog({
  open,
  onClose,
  quality,
  devices,
  videoDeviceId,
  audioDeviceId,
  cameraMirrored,
  onQualityChange,
  onVideoDeviceChange,
  onAudioDeviceChange,
  onToggleCameraMirrored,
  onRefreshDevices,
}: SenderSettingsDialogProps) {
  const handleGranted = useCallback(() => {
    void onRefreshDevices();
  }, [onRefreshDevices]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="投屏设置"
      footer={
        <Button type="button" onClick={onClose}>
          完成
        </Button>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="form-label">画面质量</label>
          <Select
            value={quality}
            onValueChange={(v) => onQualityChange(v as QualityPreset)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="4k60">4K · 60fps</SelectItem>
              <SelectItem value="4k30">4K · 30fps</SelectItem>
              <SelectItem value="1080p60">1080p · 60fps</SelectItem>
              <SelectItem value="1080p30">1080p · 30fps</SelectItem>
              <SelectItem value="720p30">720p · 30fps</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="form-label">摄像头</label>
          {devices.cameras.length > 0 && (
            <Select value={videoDeviceId} onValueChange={onVideoDeviceChange}>
              <SelectTrigger>
                <SelectValue placeholder="默认摄像头" />
              </SelectTrigger>
              <SelectContent>
                {devices.cameras.map((cam, index) => (
                  <SelectItem
                    key={cam.deviceId || `cam-${index}`}
                    value={cam.deviceId || `cam-${index}`}
                  >
                    {cam.label || `摄像头 ${index + 1}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {open && (
            <CameraPreview
              key={`${videoDeviceId}:${quality}`}
              deviceId={videoDeviceId}
              quality={quality}
              mirrored={cameraMirrored}
              onToggleMirrored={onToggleCameraMirrored}
              onGranted={handleGranted}
            />
          )}
        </div>

        <div className="space-y-2">
          <label className="form-label">麦克风</label>
          {devices.microphones.length > 0 && (
            <Select value={audioDeviceId} onValueChange={onAudioDeviceChange}>
              <SelectTrigger>
                <SelectValue placeholder="默认麦克风" />
              </SelectTrigger>
              <SelectContent>
                {devices.microphones.map((mic, index) => (
                  <SelectItem
                    key={mic.deviceId || `mic-${index}`}
                    value={mic.deviceId || `mic-${index}`}
                  >
                    {mic.label || `麦克风 ${index + 1}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {open && (
            <MicLevelMeter
              key={audioDeviceId}
              deviceId={audioDeviceId}
              onGranted={handleGranted}
            />
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
