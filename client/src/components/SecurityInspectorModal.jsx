import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Lock, Cpu, X, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function SecurityInspectorModal({
  open,
  onClose,
  roomCode,
  roomKeyFingerprint,
  passphrase,
  onApplyPassphrase,
  peers = [],
  e2eeEnabled = true,
}) {
  const { user, identityFingerprint } = useAuth();
  const [draftPassphrase, setDraftPassphrase] = useState(passphrase || '');

  if (!open) return null;

  const handleSave = (e) => {
    e.preventDefault();
    onApplyPassphrase?.(draftPassphrase);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Security and Encryption Inspector"
        className="w-full max-w-xl bg-[#21212E] rounded-[28px] p-6 shadow-2xl border border-white/10 text-[#F4F4F5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#8B5CF6] text-white flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#F4F4F5]">
                Security &amp; Encryption Inspector
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Real-time cryptographic posture for {roomCode || 'Workspace'}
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

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-[#2A2A3B] border border-white/10">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A1A1AA]">
              <KeyRound className="w-3.5 h-3.5 text-[#8B5CF6]" />
              Your ECDH P-256 Identity
            </div>
            <div className="mt-1.5 font-mono-code text-xs font-semibold text-[#F4F4F5]">
              {identityFingerprint || 'ECDH-P256-ACTIVE'}
            </div>
            <div className="mt-1 text-[11px] text-[#A1A1AA]">
              Signed in as @{user?.handle}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#2A2A3B] border border-white/10">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A1A1AA]">
              <Lock className="w-3.5 h-3.5 text-[#A3E635]" />
              Room AES-256-GCM Key
            </div>
            <div className="mt-1.5 font-mono-code text-xs font-semibold text-[#F4F4F5]">
              {roomKeyFingerprint || 'DERIVED-PBKDF2'}
            </div>
            <div className="mt-1 text-[11px] text-[#A3E635] font-medium">
              {e2eeEnabled ? 'Active on Chat, Files & Whiteboard' : 'Transport TLS only'}
            </div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-2xl bg-[#111118] border border-white/10 text-white space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-semibold">
              <Cpu className="w-4 h-4 text-[#A3E635]" />
              WebRTC Media Plane Encryption
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#A3E635] text-[#09090D] text-[10px] font-bold">
              DTLS-SRTP
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            Audio, video, and screen-sharing tracks are encrypted peer-to-peer via WebRTC DTLS-SRTP
            with ICE candidate negotiation over JWT-authenticated Socket.io signaling. Connected peers:{' '}
            <span className="text-[#F4F4F5] font-semibold">{peers.length}</span>
          </p>
        </div>

        {onApplyPassphrase && (
          <form onSubmit={handleSave} className="mt-5 space-y-3">
            <label className="block text-xs font-semibold text-[#F4F4F5]">
              Zero-Knowledge Room Passphrase (Optional)
            </label>
            <p className="text-[11px] text-[#A1A1AA]">
              Set a custom secret passphrase shared only with participants. All chat messages,
              whiteboard strokes, and uploaded files use PBKDF2 (100,000 rounds) + AES-256-GCM. Leave
              blank to use the workspace room default key.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={draftPassphrase}
                onChange={(e) => setDraftPassphrase(e.target.value)}
                placeholder="Enter custom room passphrase or leave empty"
                className="flex-1 px-4 py-2.5 rounded-full bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Apply Key
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
