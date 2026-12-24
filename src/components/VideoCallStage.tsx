import { useEffect, useRef, useState } from 'react';
import type { PeerInfo, VideoPeerState } from '../types';
import {
  CallEndIcon,
  ExpandIcon,
  FlipCameraIcon,
  MicIcon,
  MicOffIcon,
  MinimizeIcon,
  VideoIcon,
  VideoOffIcon,
} from './Icons';

interface VideoCallStageProps {
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  videoPeers: Record<string, VideoPeerState>;
  peers: PeerInfo[];
  selfNick: string;
  joined: boolean;
  muted: boolean;
  camOff: boolean;
  facing: 'user' | 'environment';
  minimized: boolean;
  busy: boolean;
  onToggleMinimize: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onJoinVideo: () => void;
  onEndCall: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function VideoSurface({
  stream,
  muted,
  mirrored,
  className,
}: {
  stream: MediaStream;
  muted: boolean;
  mirrored?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirrored ? '-scale-x-100' : ''} ${className || ''}`}
    />
  );
}

export function VideoCallStage({
  localStream,
  remoteStreams,
  videoPeers,
  peers,
  selfNick,
  joined,
  muted,
  camOff,
  facing,
  minimized,
  busy,
  onToggleMinimize,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onJoinVideo,
  onEndCall,
}: VideoCallStageProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  const remoteEntries = Object.entries(remoteStreams);
  const activeRemoteIds = Object.keys(videoPeers);
  const isVisible = joined || remoteEntries.length > 0 || activeRemoteIds.length > 0;

  useEffect(() => {
    if (!isVisible) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [isVisible]);

  if (!isVisible) return null;

  const resolvePeerLabel = (sourceId: string): string => {
    if (sourceId.startsWith('tab:')) {
      const peerId = sourceId.slice(4);
      const found = peers.find((p) => p.id === peerId) || videoPeers[peerId];
      return found ? found.nick : peerId;
    }
    if (sourceId.startsWith('p2p:')) {
      const p2pPeer = peers.find((p) => p.transport === 'p2p' && !p.isSelf);
      return p2pPeer ? p2pPeer.nick : `Peer ${sourceId.slice(4)}`;
    }
    return sourceId;
  };

  const activePeerNames = remoteEntries.map(([id]) => resolvePeerLabel(id));
  const stageTitle =
    activePeerNames.length > 0
      ? activePeerNames.join(', ')
      : activeRemoteIds.length > 0
        ? Object.values(videoPeers)
            .map((vp) => vp.nick)
            .join(', ')
        : 'Video Call';

  // Collapsed Floating Picture-in-Picture Pill Card
  if (minimized) {
    const primaryRemote = remoteEntries[0]?.[1] || null;
    const pipStream = primaryRemote || (!camOff ? localStream : null);

    return (
      <div className="pointer-events-none sticky top-2 z-20 flex justify-end px-3 pt-2 sm:px-4">
        <div className="apple-panel pointer-events-auto flex items-center gap-2.5 rounded-[20px] p-1.5 pr-2.5 shadow-2xl">
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="Expand video call"
            className="relative h-12 w-20 shrink-0 overflow-hidden rounded-[14px] bg-[#09090B] ring-1 ring-white/10"
          >
            {pipStream ? (
              <VideoSurface
                stream={pipStream}
                muted
                mirrored={!primaryRemote && facing === 'user'}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[#A1A1AA]">
                No video
              </div>
            )}
          </button>

          <div className="min-w-0 max-w-[120px]">
            <div className="truncate text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
              {stageTitle}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--md-sys-color-on-surface-variant)]">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
              <span>{formatDuration(elapsedSec)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {joined && (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  muted
                    ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                    : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                {muted ? <MicOffIcon className="h-4 w-4" /> : <MicIcon className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Expand video stage"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]"
            >
              <ExpandIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onEndCall}
              aria-label="End video call"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#DC2626] text-white transition-colors hover:bg-[#EF4444]"
            >
              <CallEndIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Expanded Sleek Carbon Video Call Stage
  return (
    <div className="shrink-0 px-3 pt-3 sm:px-4">
      <div className="apple-card mx-auto w-full max-w-[860px] overflow-hidden rounded-[24px] bg-[#09090B]">
        {/* Stage Header Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#121215]/90 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
            <span className="truncate text-[13px] font-semibold text-[#FAFAFA]">{stageTitle}</span>
            <span className="shrink-0 rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#A1A1AA]">
              {formatDuration(elapsedSec)}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="Collapse video call to picture-in-picture"
            title="Minimize to PiP"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.08] px-3 text-xs font-medium text-[#FAFAFA] transition-colors hover:bg-white/[0.14]"
          >
            <MinimizeIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Minimize</span>
          </button>
        </div>

        {/* Video Viewport */}
        <div className="relative aspect-video max-h-[340px] w-full overflow-hidden bg-[#09090B] sm:max-h-[400px]">
          {remoteEntries.length > 0 ? (
            <div
              className={`grid h-full w-full gap-1.5 p-1.5 ${
                remoteEntries.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {remoteEntries.map(([sourceId, stream]) => {
                const peerLabel = resolvePeerLabel(sourceId);
                return (
                  <div
                    key={sourceId}
                    className="relative h-full w-full overflow-hidden rounded-[18px] bg-[#121215]"
                  >
                    {/* Remote audio is played via RemoteAudioPlayer to prevent double audio echo */}
                    <VideoSurface
                      stream={stream}
                      muted
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                      {peerLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/[0.1] bg-[#1A1A1F] text-[#FAFAFA]">
                <VideoIcon className="h-6 w-6 opacity-80" />
              </div>
              <div className="text-sm font-semibold text-[#FAFAFA]">
                {activeRemoteIds.length > 0
                  ? `${Object.values(videoPeers)
                      .map((p) => p.nick)
                      .join(', ')} camera is off`
                  : 'Waiting for peer video...'}
              </div>
              <p className="max-w-xs text-xs text-[#A1A1AA]">
                Ask a connected Direct Link peer or second local tab to tap Video Call.
              </p>
            </div>
          )}

          {/* Local Camera Self-View PiP Window (mirrored on front camera) */}
          {joined && (
            <div className="absolute bottom-16 right-3 aspect-video w-[108px] overflow-hidden rounded-[16px] border border-white/[0.18] bg-[#121215] shadow-2xl sm:bottom-3.5 sm:right-3.5 sm:w-[156px]">
              {localStream && !camOff ? (
                <VideoSurface
                  stream={localStream}
                  muted
                  mirrored={facing === 'user'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#A1A1AA]">
                  <VideoOffIcon className="h-4 w-4" />
                  <span>Cam off</span>
                </div>
              )}
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                {selfNick} (You)
              </span>
            </div>
          )}

          {/* Floating Bottom Carbon/Apple Pill Controls */}
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#121215]/82 p-1.5 shadow-2xl backdrop-blur-xl">
            {joined ? (
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={muted}
                  aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                  title={muted ? 'Unmute Mic' : 'Mute Mic'}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    muted
                      ? 'bg-[#DC2626]/25 text-[#FCA5A5] ring-1 ring-[#EF4444]/40'
                      : 'bg-white/[0.1] text-[#FAFAFA] hover:bg-white/[0.18]'
                  }`}
                >
                  {muted ? <MicOffIcon className="h-4 w-4" /> : <MicIcon className="h-4 w-4" />}
                  <span className="hidden sm:inline">{muted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleCamera}
                  aria-pressed={camOff}
                  aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  title={camOff ? 'Camera On' : 'Camera Off'}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    camOff
                      ? 'bg-[#DC2626]/25 text-[#FCA5A5] ring-1 ring-[#EF4444]/40'
                      : 'bg-white/[0.1] text-[#FAFAFA] hover:bg-white/[0.18]'
                  }`}
                >
                  {camOff ? <VideoOffIcon className="h-4 w-4" /> : <VideoIcon className="h-4 w-4" />}
                  <span className="hidden sm:inline">{camOff ? 'Cam On' : 'Cam Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={onFlipCamera}
                  aria-label="Flip front and back camera"
                  title="Flip Camera"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.1] px-3.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:bg-white/[0.18] whitespace-nowrap"
                >
                  <FlipCameraIcon className="h-4 w-4" />
                  <span className="hidden sm:inline">Flip</span>
                </button>

                <button
                  type="button"
                  onClick={onEndCall}
                  aria-label="End video call"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#DC2626] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#EF4444] whitespace-nowrap"
                >
                  <CallEndIcon className="h-4 w-4" />
                  <span>End Call</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onJoinVideo}
                  disabled={busy}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#F4F4F5] px-4 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
                >
                  <VideoIcon className="h-4 w-4" />
                  <span>{busy ? 'Starting...' : 'Join with Camera'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleMinimize}
                  className="inline-flex h-10 items-center rounded-full bg-white/[0.1] px-3.5 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.18] whitespace-nowrap"
                >
                  Hide
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
