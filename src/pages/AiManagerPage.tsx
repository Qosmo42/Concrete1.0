import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Loader2,
  Send,
  Trash2,
} from 'lucide-react';
import { callAiManager } from '../lib/api';
import { makeId, nowIso } from '../lib/storage';
import type { ChatMessage, ContentDraft, ModuleId } from '../types/studio';

interface AiManagerPageProps {
  messages: ChatMessage[];
  onMessagesChange: (next: ChatMessage[]) => void;
  contextSummary: string;
  onNavigate: (moduleId: ModuleId) => void;
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const STARTER_PROMPTS = [
  'Bantu saya menyusun rencana konten mingguan untuk affiliate produk rumah tangga tanpa tampil di kamera.',
  'Saya mendapat brief dari UMKM kedai kopi untuk video iklan 30 detik. Informasi apa saja yang perlu saya tanyakan ke klien?',
  'Buatkan rencana alur produksi batch 4 video YouTube ASMR suara hujan untuk audiens USA minggu ini.',
  'Bagaimana cara mengadaptasi 1 ide video promosi agar cocok untuk TikTok, Instagram, YouTube, dan Facebook?',
];

export function AiManagerPage({
  messages,
  onMessagesChange,
  contextSummary,
  onNavigate,
  onSaveDraft,
  onNotify,
}: AiManagerPageProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  async function sendMessage(textToSend?: string) {
    const cleanText = (textToSend ?? input).trim();
    if (!cleanText || loading) return;

    setError(null);
    setConfirmClear(false);

    const userMsg: ChatMessage = {
      id: makeId('msg'),
      role: 'user',
      text: cleanText,
      createdAt: nowIso(),
    };

    const nextWithUser = [...messages, userMsg];
    onMessagesChange(nextWithUser);
    setInput('');
    setLoading(true);

    try {
      const historyPayload = messages.map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const res = await callAiManager({
        history: historyPayload,
        message: cleanText,
        contextSummary,
      });

      const assistantMsg: ChatMessage = {
        id: makeId('msg'),
        role: 'assistant',
        text: res.reply,
        clarifyingQuestions: res.clarifyingQuestions,
        actionPlan: res.actionPlan,
        suggestedModules: res.suggestedModules,
        factVsIdeaNote: res.factVsIdeaNote,
        createdAt: nowIso(),
      };

      onMessagesChange([...nextWithUser, assistantMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Manager.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function handleSavePlanAsDraft(msg: ChatMessage) {
    const planText = [
      msg.text,
      msg.actionPlan && msg.actionPlan.length > 0
        ? `\nLangkah Kerja:\n${msg.actionPlan.map((step, i) => `${i + 1}. ${step}`).join('\n')}`
        : '',
      msg.factVsIdeaNote ? `\nCatatan Fakta vs Ide:\n${msg.factVsIdeaNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    onSaveDraft({
      title: `Rencana AI Manager (${new Date(msg.createdAt).toLocaleDateString('id-ID')})`,
      businessType: 'Affiliate Marketing',
      platform: 'TikTok',
      status: 'Direncanakan',
      niche: 'Umum / Lintas Mesin Bisnis',
      language: 'Bahasa Indonesia',
      targetAudience: '',
      duration: '30-45 detik',
      contentStyle: 'Visual estetis tanpa wajah + teks layar & voice over',
      contentGoal: 'Edukasi & jangkauan audiens baru',
      hook: '',
      script: '',
      cta: '',
      storyboard: [],
      platformAdaptations: [],
      imagePrompts: '',
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: planText,
      notes: 'Disimpan dari percakapan AI Manager.',
      ownerApproved: false,
    });
    onNotify('success', 'Rencana AI Manager disimpan ke Manajemen Produksi.');
  }

  function handleClearChat() {
    onMessagesChange([]);
    setConfirmClear(false);
    setError(null);
    onNotify('info', 'Riwayat percakapan AI Manager telah dibersihkan.');
  }

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            AI Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Asisten perencanaan untuk Affiliate Marketing, Jasa Video AI, dan YouTube ASMR & Musik
            USA. Memisahkan ide kreatif dari fakta yang perlu diverifikasi.
          </p>
        </div>

        {messages.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-slate-600">Hapus riwayat?</span>
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Bersihkan Chat
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chat message area */}
      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col justify-center py-6">
            <h2 className="font-display text-lg font-semibold text-[#0B162C]">
              Apa yang ingin Anda rencanakan hari ini?
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              AI Manager memahami konteks tiga mesin bisnis Anda dan dapat mengarahkan langsung ke
              modul produksi yang sesuai. Pilih salah satu contoh atau ketik kebutuhan Anda sendiri.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-left text-sm leading-snug text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-[#0B162C]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`mb-1 flex items-center gap-2 text-xs text-slate-500 ${
                      isUser ? 'justify-end' : ''
                    }`}
                  >
                    <span className="font-medium text-slate-700">
                      {isUser ? 'Anda' : 'AI Manager'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div
                    className={`w-full rounded-xl px-4 py-3.5 text-sm leading-relaxed ${
                      isUser
                        ? 'max-w-xl bg-[#0B162C] text-white'
                        : 'border border-slate-200 bg-slate-50/70 text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {!isUser && msg.clarifyingQuestions && msg.clarifyingQuestions.length > 0 && (
                      <div className="mt-4 border-t border-slate-200 pt-3">
                        <p className="text-xs font-semibold text-[#0B162C]">
                          Pertanyaan Klarifikasi
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
                          {msg.clarifyingQuestions.map((q, idx) => (
                            <li key={idx}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {!isUser && msg.actionPlan && msg.actionPlan.length > 0 && (
                      <div className="mt-4 border-t border-slate-200 pt-3">
                        <p className="text-xs font-semibold text-[#0B162C]">Rencana Kerja Praktis</p>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                          {msg.actionPlan.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {!isUser && msg.factVsIdeaNote && (
                      <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-950">
                        <span className="font-semibold">Catatan Fakta vs Ide: </span>
                        {msg.factVsIdeaNote}
                      </div>
                    )}

                    {!isUser && msg.suggestedModules && msg.suggestedModules.length > 0 && (
                      <div className="mt-4 border-t border-slate-200 pt-3">
                        <p className="mb-2 text-xs font-semibold text-[#0B162C]">
                          Modul yang Disarankan
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.suggestedModules.map((mod) => (
                            <button
                              key={`${msg.id}-${mod.moduleId}`}
                              type="button"
                              onClick={() => onNavigate(mod.moduleId as ModuleId)}
                              title={mod.reason}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap"
                            >
                              {mod.label}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleSavePlanAsDraft(msg)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            Simpan sebagai Draft
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                <span>AI Manager sedang menyusun jawaban dan rencana kerja...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="mt-3 flex items-end gap-2.5"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          rows={2}
          disabled={loading}
          placeholder="Tulis tujuan konten, brief klien UMKM, atau pertanyaan strategi Anda... (Enter untuk kirim)"
          className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex h-[62px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Kirim
        </button>
      </form>
    </div>
  );
}
