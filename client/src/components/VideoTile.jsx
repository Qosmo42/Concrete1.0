import React, { useEffect, useRef } from 'react';
import { Mic, MicOff, User, Monitor, Hand } from 'lucide-react';

export function VideoTile({
  name,
  handle,
  avatarColor = '#2563EB',
  stream,
  muted = false,
  camOn = true,
  micOn = true,
  handRaised = false,
  isLocal = false,
  isScreen = false,
  stabilized = false,
  large = false,
  selected = false,
  onClick,
  badgeText,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream && el.srcObject !== stream) {
      el.srcObject = stream;
    }
  }, [stream]);

  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const showVideo = Boolean(stream && (camOn || isScreen));

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-[#09090D] select-none transition-all border border-white/10 ${
        large ? 'w-full h-full rounded-[24px]' : 'aspect-[16/10] rounded-[20px] cursor-pointer'
      } ${selected ? 'ring-2 ring-[#8B5CF6] ring-offset-2 ring-offset-[#181822]' : ''}`}
    >
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted || isLocal}
          className={`w-full h-full ${
            isScreen ? 'object-contain bg-[#09090D]' : 'object-cover'
          } ${stabilized && !isScreen ? 'scale-[1.03] transition-transform duration-300' : ''}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#181822] via-[#111118] to-[#09090D] text-white">
          <div
            className={`${
              large ? 'w-24 h-24 text-2xl' : 'w-12 h-12 text-sm'
            } rounded-full font-bold flex items-center justify-center shadow-lg ring-4 ring-white/15`}
            style={{ backgroundColor: avatarColor }}
          >
            {initials}
          </div>
          {large && (
            <div className="mt-3 text-sm font-medium text-white/75">
              {name} · Camera Paused
            </div>
          )}
        </div>
      )}

      {/* Top badge if screen sharing or local */}
      {(badgeText || isScreen) && (
        <div className="absolute top-3 left-3 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/45 backdrop-blur-md text-white text-[11px] font-semibold">
          {isScreen && <Monitor className="w-3.5 h-3.5 text-[#B7F03D]" />}
          <span>{badgeText || 'Screen Share'}</span>
        </div>
      )}

      {/* Raised Hand Badge */}
      {handRaised && (
        <div className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-[#0B0D0F] text-[11px] font-bold shadow-md">
          <Hand className="w-3.5 h-3.5" />
          <span>Hand</span>
        </div>
      )}

      {/* Bottom-left frosted pill nameplate matching Image 2 */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/35 backdrop-blur-md text-white text-xs font-medium border border-white/10">
        <User className="w-3.5 h-3.5 opacity-80" />
        <span className="truncate max-w-[140px]">
          {name}
          {isLocal ? ' (You)' : ''}
        </span>
      </div>

      {/* Bottom-right frosted mute/unmute icon matching Image 2 */}
      <div
        className={`absolute bottom-3 right-3 w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center border border-white/15 ${
          micOn ? 'bg-black/35 text-white' : 'bg-black/45 text-white/85'
        }`}
        title={micOn ? `${handle || name} mic on` : `${handle || name} muted`}
      >
        {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
      </div>
    </div>
  );
}
