import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Music2,
  Paperclip,
  Plus,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  DRFT_MODELS,
  type AnalyzedFile,
  type AppSettings,
  type ChatMessage,
  type ChatSession,
  type DrftModelId,
  type LanguageCode,
} from '../types';
import { detectUserLanguage, getLanguageInfo, LANGUAGES } from '../lib/languages';
import { sendChatToServer, type ChatApiMessage } from '../lib/api';
import { analyzeFileInBrowser, formatBytes } from '../lib/fileAnalyzer';
import { MarkdownRenderer } from './MarkdownRenderer';

const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY_MESSAGES = 20;

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface Props {
  chat: ChatSession | null;
  settings: AppSettings;
  isOnline: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveChat: (chat: ChatSession) => void;
  onNewChat: () => void;
}

const STARTER_PROMPTS = [
  { label: 'Say Hi', query: 'Hi' },
  { label: 'Who is Virat Kohli', query: 'Who is Virat Kohli' },
  { label: 'HTML calculator', query: 'Write HTML code for a calculator' },
  { label: 'UPI safety in Hinglish', query: 'UPI payment safe kaise rakhein?' },
];

export const ChatView: React.FC<Props> = ({
  chat,
  settings,
  isOnline,
  onUpdateSettings,
  onSaveChat,
  onNewChat,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [attachment, setAttachment] = useState<AnalyzedFile | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [inputError, setInputError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const messages = chat?.messages || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending, messages[messages.length - 1]?.content]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFileError('');
    setInputError('');
    setFileBusy(true);
    try {
      const analyzed = await analyzeFileInBrowser(file);
      setAttachment(analyzed);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Could not read file.');
    } finally {
      setFileBusy(false);
    }
  };

  const toggleVoiceInput = () => {
    setVoiceError('');
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }
    const rec = new SR();
    rec.lang = getLanguageInfo(settings.language).speechLocale;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => {
          const next = prev ? `${prev} ${transcript}` : transcript;
          return next.slice(0, MAX_MESSAGE_CHARS);
        });
      }
    };
    rec.onerror = () => {
      setVoiceError('Could not capture voice. Check microphone permission.');
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const handleSpeak = (msg: ChatMessage) => {
    if (!('speechSynthesis' in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = msg.content.replace(/```[\s\S]*?```/g, ' code block omitted ').replace(/[*#`]/g, '');
    const utt = new SpeechSynthesisUtterance(cleanText);
    const langCode = msg.language || detectUserLanguage(msg.content, settings.language);
    utt.lang = getLanguageInfo(langCode).speechLocale;
    utt.rate = 0.98;
    utt.onend = () => setSpeakingId(null);
    utt.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utt);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const activeModelDef = DRFT_MODELS.find((m) => m.id === settings.selectedDrftModel) || DRFT_MODELS[1];

  const sendMessage = async (overrideText?: string) => {
    const rawText = (overrideText ?? input).trim();
    if ((!rawText && !attachment) || sending) return;

    if (rawText.length > MAX_MESSAGE_CHARS) {
      setInputError(`Message is too long. Maximum is ${MAX_MESSAGE_CHARS} characters.`);
      return;
    }

    setVoiceError('');
    setFileError('');
    setInputError('');

    const detectedLang = detectUserLanguage(rawText || attachment?.extractedText || '', settings.language);

    // Media attachments without text show local file info only
    const isMediaOnlyWithoutText =
      attachment &&
      !rawText &&
      (attachment.category === 'image' || attachment.category === 'video' || attachment.category === 'audio');

    let promptForAI = rawText;
    if (attachment?.extractedText && (attachment.category === 'text' || attachment.category === 'pdf')) {
      const basePrompt = rawText || `Summarize and explain the file "${attachment.name}".`;
      const header = `\n\n[Extracted text from "${attachment.name}" (${attachment.category}):\n`;
      const footer = `\n]`;
      const remaining = Math.max(0, MAX_MESSAGE_CHARS - basePrompt.length - header.length - footer.length);
      promptForAI =
        remaining > 80
          ? `${basePrompt}${header}${attachment.extractedText.slice(0, remaining)}${footer}`
          : basePrompt.slice(0, MAX_MESSAGE_CHARS);
    } else if (!rawText && attachment) {
      promptForAI = `Attached file: ${attachment.name} (${formatBytes(attachment.size)})`;
    } else if (
      rawText &&
      attachment &&
      (attachment.category === 'image' || attachment.category === 'video' || attachment.category === 'audio')
    ) {
      promptForAI = `${rawText}\n\n[Note: The user attached a ${attachment.category} file named "${attachment.name}" (${formatBytes(attachment.size)}). You cannot see or read images, video, or audio files. Tell them honestly if needed.]`;
    }

    const now = Date.now();
    const baseChat: ChatSession = chat
      ? { ...chat }
      : {
          id: `chat-${now}`,
          title: (rawText || attachment?.name || 'New Chat').slice(0, 44),
          createdAt: now,
          updatedAt: now,
          messages: [],
        };

    const userMsg: ChatMessage = {
      id: `u-${now}`,
      role: 'user',
      content: rawText || `File info: ${attachment?.name}`,
      createdAt: now,
      language: detectedLang,
      attachment: attachment || undefined,
    };

    const assistantId = `a-${now + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      language: detectedLang,
      modelUsed: activeModelDef.name,
      status: 'loading',
    };

    const updatedChat: ChatSession = {
      ...baseChat,
      title: baseChat.messages.length === 0 ? (rawText || attachment?.name || 'New Chat').slice(0, 44) : baseChat.title,
      updatedAt: now,
      messages: [...baseChat.messages, userMsg, placeholderMsg],
    };

    setInput('');
    setAttachment(null);
    setSending(true);
    onSaveChat(updatedChat);

    const patchAssistant = (updater: (m: ChatMessage) => ChatMessage) => {
      const nextMsgs = updatedChat.messages.map((m) => (m.id === assistantId ? updater(m) : m));
      updatedChat.messages = nextMsgs;
      updatedChat.updatedAt = Date.now();
      onSaveChat({ ...updatedChat });
    };

    if (isMediaOnlyWithoutText) {
      patchAssistant((m) => ({
        ...m,
        content: 'Images, video, and audio are not sent to chat. Only file info is shown.',
        status: 'done',
      }));
      setSending(false);
      return;
    }

    if (!isOnline) {
      patchAssistant((m) => ({
        ...m,
        content: 'You are offline. Old chats remain readable, and new answers will work once your internet returns.',
        status: 'error',
      }));
      setSending(false);
      return;
    }

    // Build last 20 messages including the current user prompt (keeping prior errors out)
    const priorHistory: ChatApiMessage[] = baseChat.messages
      .filter((m) => m.status !== 'error' && m.status !== 'loading' && m.content.trim().length > 0)
      .slice(-(MAX_HISTORY_MESSAGES - 1))
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, MAX_MESSAGE_CHARS),
      }));

    const payloadMessages: ChatApiMessage[] = [
      ...priorHistory,
      { role: 'user', content: promptForAI.slice(0, MAX_MESSAGE_CHARS) },
    ];

    const result = await sendChatToServer(payloadMessages, settings.selectedDrftModel);

    if (result.ok && result.reply) {
      patchAssistant((m) => ({
        ...m,
        content: result.reply!,
        modelUsed: activeModelDef.name,
        status: 'done',
      }));
      if (settings.autoSpeak) {
        handleSpeak({
          ...placeholderMsg,
          content: result.reply,
          language: detectedLang,
        });
      }
    } else {
      patchAssistant((m) => ({
        ...m,
        content: result.error || 'Server busy, try again in a minute.',
        status: 'error',
      }));
    }

    setSending(false);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Compact toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-white/[0.07] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="DRFT Model"
            value={settings.selectedDrftModel}
            onChange={(e) => onUpdateSettings({ selectedDrftModel: e.target.value as DrftModelId })}
            className="min-h-[44px] px-3 rounded-lg bg-[#14181F] border border-white/10 text-xs font-medium text-zinc-100 focus:outline-none focus:border-amber-500/60"
          >
            {DRFT_MODELS.map((m) => (
              <option key={m.id} value={m.id} className="bg-[#12151B]">
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Language"
            value={settings.language}
            onChange={(e) => onUpdateSettings({ language: e.target.value as LanguageCode })}
            className="min-h-[44px] px-3 rounded-lg bg-[#14181F] border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-amber-500/60"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="bg-[#12151B]">
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onNewChat}
            className="min-h-[44px] px-3 rounded-lg bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Chat</span>
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-5 min-h-0">
        <div className="max-w-3xl mx-auto flex flex-col gap-4">
          {messages.length === 0 ? (
            <div className="pt-6 sm:pt-12 pb-6">
              <div className="mb-8">
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 text-balance">
                  Ask anything in your language
                </h2>
                <p className="text-sm text-zinc-400 mt-2">
                  Type in English, Hindi, Hinglish, or any Indian language and DRFT AI replies in your language.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => void sendMessage(s.query)}
                    className="min-h-[72px] text-left p-4 rounded-xl border border-white/[0.08] bg-[#12161C]/90 hover:bg-white/[0.08] hover:border-amber-500/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                      <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{s.label}</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5 line-clamp-2">{s.query}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col w-full min-w-0 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-sm bg-white/[0.09] border border-white/[0.1] px-4 py-3 text-[15px] text-zinc-100 break-words overflow-hidden">
                    {msg.attachment && <AttachmentPreview file={msg.attachment} compact />}
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  </div>
                ) : (
                  <div className="w-full min-w-0 rounded-2xl bg-[#12161C]/90 border border-white/[0.08] px-4 py-3.5 overflow-hidden">
                    <div className="flex items-center gap-1.5 mb-2 text-xs text-zinc-500 min-w-0">
                      <span className="font-semibold text-amber-400 shrink-0">DRFT AI</span>
                      {msg.modelUsed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{msg.modelUsed}</span>
                        </>
                      )}
                    </div>

                    {msg.status === 'loading' ? (
                      <div className="py-2 flex items-center gap-2 text-sm text-zinc-400">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                        <span>Thinking...</span>
                      </div>
                    ) : (
                      <div className="w-full min-w-0 break-words">
                        <MarkdownRenderer content={msg.content} />
                      </div>
                    )}

                    {/* Action buttons always stacked cleanly below content */}
                    {msg.status !== 'loading' && msg.content && (
                      <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="min-h-[44px] px-3 rounded-lg text-xs text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.07] flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-400" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeak(msg)}
                          className="min-h-[44px] px-3 rounded-lg text-xs text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.07] flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {speakingId === msg.id ? (
                            <>
                              <Square className="w-4 h-4 text-amber-400" />
                              <span className="text-amber-400">Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-4 h-4" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} className="h-2 shrink-0" />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-white/[0.08] bg-[#0B0D10]/95 px-3 sm:px-4 pt-2.5 pb-3 shrink-0">
        <div className="max-w-3xl mx-auto">
          {/* File attachment card */}
          {attachment && (
            <div className="mb-2.5 relative">
              <AttachmentPreview file={attachment} />
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove file"
                className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-lg bg-black/80 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {(fileError || voiceError || inputError) && (
            <p className="text-xs text-red-400 mb-2 px-1">{fileError || voiceError || inputError}</p>
          )}
          {fileBusy && (
            <p className="text-xs text-amber-300 mb-2 px-1">Reading file locally in your browser...</p>
          )}

          <div className="flex items-end gap-1.5 rounded-2xl border border-white/15 bg-[#14181F] p-1.5 focus-within:border-amber-500/60 transition">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,text/*,audio/*,video/*,.md,.json,.csv,.py,.js,.ts,.tsx"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach file (up to 50 MB)"
              aria-label="Attach file"
              className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <textarea
              rows={1}
              maxLength={MAX_MESSAGE_CHARS}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (inputError) setInputError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask DRFT AI anything..."
              className="flex-1 min-w-0 bg-transparent text-[15px] text-zinc-100 placeholder:text-zinc-500 placeholder:truncate py-2.5 px-1 resize-none max-h-36 focus:outline-none leading-snug"
            />

            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Stop voice input' : 'Voice input'}
              aria-label={listening ? 'Stop voice input' : 'Voice input'}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer ${
                listening
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : 'text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.08]'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={sending || (!input.trim() && !attachment)}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>

          {input.length > 3500 && (
            <p className="text-[11px] text-zinc-500 text-right mt-1 tabular-nums">
              {input.length}/{MAX_MESSAGE_CHARS}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

const AttachmentPreview: React.FC<{ file: AnalyzedFile; compact?: boolean }> = ({ file, compact }) => {
  const icon =
    file.category === 'image' ? (
      <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
    ) : file.category === 'video' ? (
      <Film className="w-4 h-4 text-amber-400 shrink-0" />
    ) : file.category === 'audio' ? (
      <Music2 className="w-4 h-4 text-amber-400 shrink-0" />
    ) : (
      <FileText className="w-4 h-4 text-amber-400 shrink-0" />
    );

  return (
    <div
      className={`rounded-xl border border-white/10 bg-[#12161C] p-3 text-xs text-zinc-300 ${
        compact ? 'mb-2.5' : ''
      }`}
    >
      <div className="flex items-center gap-2 pr-8 min-w-0">
        {icon}
        <span className="font-medium text-zinc-100 truncate">{file.name}</span>
        <span className="text-zinc-500 tabular-nums shrink-0">· {formatBytes(file.size)}</span>
      </div>

      {file.category === 'image' && file.previewDataUrl && (
        <div className="mt-2.5 flex items-center gap-3">
          <img
            src={file.previewDataUrl}
            alt={file.name}
            className="w-16 h-16 rounded-lg object-cover border border-white/10 shrink-0"
          />
          <div className="space-y-1 min-w-0 text-zinc-400">
            {file.dimensions && (
              <p className="tabular-nums">
                {file.dimensions.width} × {file.dimensions.height} px
              </p>
            )}
            <p className="truncate">{file.type}</p>
          </div>
        </div>
      )}

      {file.category === 'video' && file.dimensions && (
        <p className="mt-2 text-zinc-400 tabular-nums">
          {file.dimensions.width} × {file.dimensions.height} px · {file.type}
        </p>
      )}

      {file.category === 'audio' && file.audioMeta && (
        <p className="mt-2 text-zinc-400 tabular-nums">
          {file.audioMeta.duration.toFixed(1)}s · {file.audioMeta.sampleRate} Hz · {file.audioMeta.channels} ch
        </p>
      )}

      {(file.category === 'text' || file.category === 'pdf') && file.extractedText && !compact && (
        <p className="mt-2 text-[11px] text-zinc-400 line-clamp-3 font-mono bg-black/30 p-2 rounded-lg">
          {file.extractedText.slice(0, 260)}
        </p>
      )}

      {file.note && <p className="mt-2 text-[11px] text-zinc-400">{file.note}</p>}
    </div>
  );
};
