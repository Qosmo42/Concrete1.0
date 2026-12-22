import { useState } from "react";
import { SenderForm } from "@/components/send/SenderForm";
import { SenderLiveStage } from "@/components/send/SenderLiveStage";
import { SenderSettingsDialog } from "@/components/send/SenderSettingsDialog";
import { useWebsite } from "@/contexts/WebsiteContext";
import { useSenderSession } from "@/hooks/useSenderSession";

export default function SendPage() {
  const config = useWebsite();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const session = useSenderSession();

  return (
    <>
      {session.status === "casting" ? (
        <SenderLiveStage
          receiverName={session.receiverName}
          source={session.source}
          micEnabled={session.micEnabled}
          cameraMirrored={session.cameraMirrored}
          transport={session.transport}
          elapsedSeconds={session.elapsedSeconds}
          switchingSource={session.switchingSource}
          onSwitchSource={(next) => void session.switchLiveSource(next)}
          onToggleMic={() => void session.toggleLiveMic()}
          onToggleCameraMirrored={() => void session.toggleCameraMirrored()}
          onOpenSettings={() => setSettingsOpen(true)}
          onStop={session.stopCast}
        />
      ) : (
        <SenderForm
          code={session.code}
          source={session.source}
          micEnabled={session.micEnabled}
          status={session.status}
          receiverName={session.receiverName}
          pairCode={session.pairCode}
          challengeEnabled={config.challenge_enabled}
          onCodeChange={session.setCode}
          onSourceChange={session.setSource}
          onToggleMic={() => void session.toggleLiveMic()}
          onOpenSettings={() => setSettingsOpen(true)}
          onStart={() => void session.startCast()}
          onCancel={session.stopCast}
        />
      )}

      <SenderSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        quality={session.quality}
        devices={session.devices}
        videoDeviceId={session.videoDeviceId}
        audioDeviceId={session.audioDeviceId}
        cameraMirrored={session.cameraMirrored}
        onQualityChange={session.setQuality}
        onVideoDeviceChange={session.setVideoDeviceId}
        onAudioDeviceChange={session.setAudioDeviceId}
        onToggleCameraMirrored={() => void session.toggleCameraMirrored()}
        onRefreshDevices={session.refreshDevices}
      />
    </>
  );
}
