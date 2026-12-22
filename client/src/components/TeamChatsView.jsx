import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Lock,
  Unlock,
  Paperclip,
  Download,
  ShieldCheck,
  Hash,
  Plus,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '../services/api.js';
import { getSocket } from '../services/socket.js';
import {
  deriveRoomKey,
  encryptText,
  decryptText,
  encryptBuffer,
  decryptBuffer,
} from '../services/crypto.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { UserAvatar } from './Logo.jsx';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TeamChatsView({ rooms, onCreateChannel, onOpenVideoRoom }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const chatChannels = rooms.filter((r) => r.category === 'team-chat');
  const [selectedCode, setSelectedCode] = useState(
    chatChannels[0]?.code || rooms[0]?.code || 'PRODUCT-GENERAL'
  );
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [roomKeyInfo, setRoomKeyInfo] = useState(null);
  const [e2eeEnabled, setE2eeEnabled] = useState(true);
  const [showCipherPreview, setShowCipherPreview] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    if (!selectedCode && chatChannels.length > 0) {
      setSelectedCode(chatChannels[0].code);
    }
  }, [chatChannels, selectedCode]);

  useEffect(() => {
    let active = true;
    async function initKeyAndLoad() {
      if (!selectedCode) return;
      const derived = await deriveRoomKey(selectedCode, passphrase);
      if (!active) return;
      setRoomKeyInfo(derived);

      const sock = getSocket();
      if (sock) {
        sock.emit('join-room', { roomCode: selectedCode });
      }

      const data = await api.getMessages(selectedCode);
      if (!active) return;
      const decrypted = await Promise.all(
        (data.messages || []).map(async (m) => {
          if (!m.isEncrypted) {
            return { ...m, displayText: m.plaintext, decryptFailed: false };
          }
          try {
            const plain = await decryptText(derived.key, m.ciphertext, m.iv);
            return { ...m, displayText: plain, decryptFailed: false };
          } catch {
            return {
              ...m,
              displayText: '[Encrypted message — unlock with matching room passphrase]',
              decryptFailed: true,
            };
          }
        })
      );
      if (active) setMessages(decrypted);
    }
    initKeyAndLoad();
    return () => {
      active = false;
    };
  }, [selectedCode, passphrase]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !roomKeyInfo) return;

    const handleIncoming = async (msg) => {
      if (msg.roomCode !== selectedCode) return;
      let displayText = msg.plaintext || '';
      let decryptFailed = false;
      if (msg.isEncrypted) {
        try {
          displayText = await decryptText(roomKeyInfo.key, msg.ciphertext, msg.iv);
        } catch {
          displayText = '[Encrypted message — unlock with matching room passphrase]';
          decryptFailed = true;
        }
      }
      setMessages((prev) => {
        if (prev.some((p) => p.id === msg.id)) return prev;
        return [...prev, { ...msg, displayText, decryptFailed }];
      });
    };

    sock.on('chat-message', handleIncoming);
    return () => {
      sock.off('chat-message', handleIncoming);
    };
  }, [selectedCode, roomKeyInfo]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || !selectedCode) return;
    const text = input.trim();
    setInput('');
    const sock = getSocket();
    if (!sock) return;

    if (e2eeEnabled && roomKeyInfo?.key) {
      const { ciphertext, iv } = await encryptText(roomKeyInfo.key, text);
      sock.emit('chat-message', {
        roomCode: selectedCode,
        isEncrypted: true,
        ciphertext,
        iv,
        keyFingerprint: roomKeyInfo.fingerprint,
      });
    } else {
      sock.emit('chat-message', {
        roomCode: selectedCode,
        isEncrypted: false,
        plaintext: text,
      });
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCode) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('roomCode', selectedCode);
      formData.append('originalName', file.name);
      formData.append('originalMimeType', file.type || 'application/octet-stream');
      formData.append('originalSize', String(file.size));

      if (e2eeEnabled && roomKeyInfo?.key) {
        const buf = await file.arrayBuffer();
        const { encryptedBlob, iv } = await encryptBuffer(roomKeyInfo.key, buf);
        formData.append('isEncrypted', 'true');
        formData.append('iv', iv);
        formData.append('keyFingerprint', roomKeyInfo.fingerprint);
        formData.append('file', encryptedBlob, `${file.name}.enc`);
      } else {
        formData.append('isEncrypted', 'false');
        formData.append('file', file);
      }

      await api.uploadFile(formData);
      addToast(`Uploaded ${e2eeEnabled ? 'encrypted ' : ''}file: ${file.name}`, 'security');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (fileMeta) => {
    try {
      const raw = await api.downloadFileRaw(fileMeta.id);
      let finalBlob;
      if (raw.isEncrypted && roomKeyInfo?.key) {
        const plainBuf = await decryptBuffer(roomKeyInfo.key, raw.buffer, raw.iv);
        finalBlob = new Blob([plainBuf], { type: fileMeta.mimeType || 'application/octet-stream' });
      } else {
        finalBlob = new Blob([raw.buffer], { type: fileMeta.mimeType || 'application/octet-stream' });
      }
      const url = URL.createObjectURL(finalBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileMeta.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      addToast('Unable to decrypt file — check room passphrase', 'error');
    }
  };

  const handleCreateChannelSubmit = async (e) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    const label = newChannelName.trim().startsWith('#')
      ? newChannelName.trim()
      : `# ${newChannelName.trim()}`;
    const room = await onCreateChannel({ title: label, category: 'team-chat' });
    setNewChannelName('');
    if (room?.code) setSelectedCode(room.code);
  };

  const currentChannel = rooms.find((r) => r.code === selectedCode);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-145px)] min-h-[520px]">
      {/* Channel List */}
      <div className="lg:col-span-4 bg-[#21212E] rounded-[28px] p-5 border border-white/10 flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-[#F4F4F5]">Team Channels</h2>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#A3E635]/15 text-[#A3E635]">
            Socket.io Live
          </span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {rooms.map((room) => (
            <button
              key={room.code}
              type="button"
              onClick={() => setSelectedCode(room.code)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                selectedCode === room.code
                  ? 'bg-[#8B5CF6] text-white'
                  : 'hover:bg-[#2A2A3B] text-[#F4F4F5]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Hash className="w-4 h-4 shrink-0 opacity-75" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{room.title}</div>
                  <div
                    className={`text-[10px] font-mono-code ${
                      selectedCode === room.code ? 'text-white/75' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {room.code}
                  </div>
                </div>
              </div>
              {selectedCode === room.code && (
                <span className="w-2 h-2 rounded-full bg-[#A3E635] shrink-0" />
              )}
            </button>
          ))}
        </div>

        <form onSubmit={handleCreateChannelSubmit} className="mt-4 pt-3 border-t border-white/10 flex gap-2">
          <input
            type="text"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder="New #channel..."
            className="flex-1 px-3.5 py-2 rounded-full bg-[#2A2A3B] border border-white/10 text-xs text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          />
          <button
            type="submit"
            disabled={!newChannelName.trim()}
            className="p-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white disabled:opacity-40 cursor-pointer"
            title="Create channel"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Chat Thread */}
      <div className="lg:col-span-8 bg-[#21212E] rounded-[28px] border border-white/10 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#F4F4F5]">
                {currentChannel?.title || selectedCode}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#2A2A3B] font-mono-code text-[10px] font-semibold text-[#A1A1AA]">
                {roomKeyInfo?.fingerprint || 'KEY-READY'}
              </span>
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              Client-side AES-256-GCM encryption before Socket.io transmission
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Optional secret key..."
              className="px-3 py-1.5 rounded-full bg-[#2A2A3B] border border-white/10 text-xs text-[#F4F4F5] placeholder-[#A1A1AA]/60 w-40 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
            <button
              type="button"
              onClick={() => setShowCipherPreview((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#2A2A3B] border border-white/10 text-[#F4F4F5] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              title="Toggle raw ciphertext inspection"
            >
              {showCipherPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              Cipher
            </button>
            <button
              type="button"
              onClick={() => setE2eeEnabled((v) => !v)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                e2eeEnabled
                  ? 'bg-[#A3E635]/15 text-[#A3E635] border border-[#A3E635]/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {e2eeEnabled ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {e2eeEnabled ? 'E2EE On' : 'Plaintext'}
            </button>
            {onOpenVideoRoom && (
              <button
                type="button"
                onClick={() => onOpenVideoRoom(selectedCode)}
                className="px-3.5 py-1.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold cursor-pointer"
              >
                Start Call
              </button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((msg) => {
            const isMine = msg.senderId === user?.id;
            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isMine ? 'flex-row-reverse text-right' : ''}`}
              >
                <UserAvatar name={msg.senderName} color={msg.senderColor} size="sm" />
                <div className={`max-w-[75%] ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                  <div className="flex items-center gap-2 text-[11px] text-[#A1A1AA] mb-1">
                    <span className="font-semibold text-[#F4F4F5]">{msg.senderName}</span>
                    <span>@{msg.senderHandle}</span>
                    {msg.isEncrypted && (
                      <ShieldCheck className="w-3 h-3 text-[#A3E635]" title="AES-256-GCM encrypted" />
                    )}
                  </div>
                  <div
                    className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      isMine
                        ? 'bg-[#8B5CF6] text-white rounded-tr-sm'
                        : 'bg-[#2A2A3B] text-[#F4F4F5] rounded-tl-sm border border-white/5'
                    } ${msg.decryptFailed ? 'italic text-amber-300' : ''}`}
                  >
                    {msg.displayText}
                    {msg.file && (
                      <button
                        type="button"
                        onClick={() => handleDownload(msg.file)}
                        className={`mt-2 w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                          isMine
                            ? 'bg-black/25 hover:bg-black/35 text-white'
                            : 'bg-[#181822] hover:bg-[#111118] text-[#F4F4F5] border border-white/10'
                        }`}
                      >
                        <span className="truncate">
                          {msg.file.originalName} ({formatBytes(msg.file.size)})
                        </span>
                        <Download className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )}
                  </div>
                  {showCipherPreview && msg.isEncrypted && (
                    <div className="mt-1 px-2.5 py-1 rounded-lg bg-[#09090D] text-[#A3E635] font-mono-code text-[10px] max-w-md truncate border border-white/10">
                      AES-GCM iv={msg.iv.slice(0, 10)}… ct={msg.ciphertext.slice(0, 26)}…
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={sendMessage}
          className="px-5 py-4 border-t border-white/10 bg-[#181822]/70 flex items-center gap-2.5"
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-full bg-[#2A2A3B] border border-white/10 hover:bg-[#35354B] text-[#F4F4F5] cursor-pointer"
            title="Encrypt & share file"
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              e2eeEnabled
                ? 'Write an AES-256-GCM encrypted message...'
                : 'Write a message...'
            }
            className="flex-1 px-4 py-2.5 rounded-full bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="px-5 py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
