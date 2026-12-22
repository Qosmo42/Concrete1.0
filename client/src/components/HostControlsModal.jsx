import React from 'react';
import {
  Crown,
  Hand,
  Lock,
  MessageSquareOff,
  MicOff,
  Monitor,
  PenTool,
  PhoneOff,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';

function HostSwitch({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
        checked ? 'bg-[#8B5CF6]' : 'bg-[#3B3B52]'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function HostControlsModal({
  open,
  onClose,
  roomCode,
  isLocked,
  waitingRoomEnabled,
  hostControls,
  waitingQueue = [],
  onUpdatePolicy,
  onMuteAll,
  onLowerAllHands,
  onAdmitAll,
  onAdmitUser,
  onDenyUser,
  onEndMeetingForAll,
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Host Controls"
        className="w-full max-w-xl bg-[#21212E] rounded-[28px] p-6 shadow-2xl border border-white/10 max-h-[90vh] overflow-y-auto text-[#F4F4F5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#111118] border border-white/10 text-[#A3E635] flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#F4F4F5]">Host Controls</h2>
              <p className="text-xs text-[#A1A1AA]">
                Manage Waiting Room, participant permissions, and moderation for {roomCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#2A2A3B] text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Moderation Actions */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onMuteAll}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#2A2A3B] hover:bg-[#35354B] border border-white/10 text-xs font-semibold text-[#F4F4F5] cursor-pointer"
          >
            <MicOff className="w-4 h-4 text-rose-400" />
            Mute All Participants
          </button>

          <button
            type="button"
            onClick={onLowerAllHands}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#2A2A3B] hover:bg-[#35354B] border border-white/10 text-xs font-semibold text-[#F4F4F5] cursor-pointer"
          >
            <Hand className="w-4 h-4 text-amber-400" />
            Lower All Hands
          </button>
        </div>

        {/* Waiting Room Queue (when non-empty) */}
        {waitingQueue.length > 0 && (
          <div className="mt-5 p-4 rounded-2xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F4F4F5] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#8B5CF6]" />
                Waiting Room Queue ({waitingQueue.length})
              </span>
              <button
                type="button"
                onClick={onAdmitAll}
                className="px-3 py-1 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[11px] font-semibold cursor-pointer"
              >
                Admit All
              </button>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {waitingQueue.map((w) => (
                <div
                  key={w.socketId}
                  className="flex items-center justify-between gap-2 bg-[#21212E] px-3 py-2 rounded-xl border border-white/10"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F4F4F5] truncate">{w.name}</div>
                    <div className="text-[10px] text-[#A1A1AA]">@{w.handle}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAdmitUser(w.socketId)}
                      className="px-2.5 py-1 rounded-full bg-[#A3E635] text-[#09090D] text-[11px] font-bold cursor-pointer"
                    >
                      Admit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDenyUser(w.socketId)}
                      className="px-2.5 py-1 rounded-full bg-[#2A2A3B] hover:bg-rose-500/20 hover:text-rose-300 text-[#A1A1AA] text-[11px] font-semibold cursor-pointer"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Access & Waiting Room Policy */}
        <div className="mt-5 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            Access &amp; Security
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5">
            <span className="flex items-center gap-2.5 text-xs font-semibold text-[#F4F4F5]">
              <UserCheck className="w-4 h-4 text-[#8B5CF6]" />
              Waiting Room (Approve joiners)
            </span>
            <HostSwitch
              checked={Boolean(waitingRoomEnabled)}
              onChange={(val) => onUpdatePolicy({ waitingRoomEnabled: val })}
            />
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5">
            <span className="flex items-center gap-2.5 text-xs font-semibold text-[#F4F4F5]">
              <Lock className="w-4 h-4 text-rose-400" />
              Lock Meeting (Block all new entries)
            </span>
            <HostSwitch
              checked={Boolean(isLocked)}
              onChange={(val) => onUpdatePolicy({ isLocked: val })}
            />
          </div>
        </div>

        {/* Participant Permissions */}
        <div className="mt-5 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            Let Participants
          </div>

          {[
            {
              key: 'allowParticipantMic',
              label: 'Unmute their microphone',
              icon: MicOff,
            },
            {
              key: 'allowParticipantCam',
              label: 'Turn on their camera',
              icon: Video,
            },
            {
              key: 'allowScreenShare',
              label: 'Share their screen',
              icon: Monitor,
            },
            {
              key: 'allowWhiteboard',
              label: 'Edit collaborative whiteboard',
              icon: PenTool,
            },
            {
              key: 'allowChat',
              label: 'Send chat messages',
              icon: MessageSquareOff,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.key}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#F4F4F5]">
                  <Icon className="w-4 h-4 text-[#A1A1AA]" />
                  {item.label}
                </span>
                <HostSwitch
                  checked={hostControls?.[item.key] ?? true}
                  onChange={(val) =>
                    onUpdatePolicy({
                      hostControls: {
                        ...hostControls,
                        [item.key]: val,
                      },
                    })
                  }
                />
              </div>
            );
          })}
        </div>

        {/* Danger Zone */}
        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#A1A1AA]">
            Ends the session immediately for every attendee.
          </span>
          <button
            type="button"
            onClick={onEndMeetingForAll}
            className="px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            End Meeting for All
          </button>
        </div>
      </div>
    </div>
  );
}
