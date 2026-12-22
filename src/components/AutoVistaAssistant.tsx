import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, MessageSquare, Send, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { askShowroomAssistant } from '../lib/assistant-engine.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { ChatActionLink, ChatMessage } from '../types/index.ts';

const SUGGESTED_PROMPTS = [
  'What are your timings?',
  'Show SUVs under $35k',
  'Check open slots tomorrow',
  'Calculate EMI for $45000',
];

export function AutoVistaAssistant() {
  const { pathname } = useRouter();
  const { allCars, showroomInfo, getEffectiveStatus } = useVehicleMedia();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Welcome to AutoVista Motors. Ask me about showroom timings, location, live inventory, open test drive slots, or EMI payments.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  // Hide the floating launcher on the dedicated full-page /chat screen.
  if (pathname === '/chat' || pathname === '/chat/') {
    return null;
  }

  const streamAssistantText = (fullText: string, links?: ChatActionLink[]) => {
    const messageId = `ast-${Date.now()}`;
    const words = fullText.split(' ');
    let idx = 0;

    setMessages((prev) => [
      ...prev,
      { id: messageId, role: 'assistant', content: '', timestamp: new Date().toISOString() },
    ]);

    const interval = setInterval(() => {
      idx += 3;
      const slice = words.slice(0, idx).join(' ');
      const done = idx >= words.length;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: done ? fullText : slice, links: done ? links : undefined }
            : m,
        ),
      );

      if (done) {
        clearInterval(interval);
        setStreaming(false);
      }
    }, 24);
  };

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || streaming) return;

    setInput('');
    setStreaming(true);

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    const result = await askShowroomAssistant(trimmed, nextHistory, {
      allCars,
      showroomInfo,
      getEffectiveStatus,
    });
    streamAssistantText(result.content, result.links);
  };

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-50 flex flex-col items-end">
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-label="AutoVista Assistant"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-96 h-[500px] max-h-[calc(100svh-5.5rem)] rounded-2xl glass-overlay shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  AutoVista Assistant
                </h2>
                <p className="text-xs text-zinc-400">Live inventory, hours, slots & finance</p>
              </div>
              <div className="flex items-center gap-1">
                <Link
                  href="/chat"
                  onClick={() => setOpen(false)}
                  aria-label="Open full-page chatbot"
                  title="Open full-page chatbot"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              ref={scrollRef}
              data-lenis-prevent
              className="flex-1 overflow-y-auto p-4 space-y-4"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[#E11D2E] text-white'
                        : 'bg-white/[0.06] text-zinc-200 border border-white/[0.06]'
                    }`}
                  >
                    {msg.content || <span className="text-zinc-400">Checking…</span>}
                  </div>
                  {msg.links && msg.links.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 max-w-[92%]">
                      {msg.links.map((link) => (
                        <Link
                          key={link.href + link.label}
                          href={link.href}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-white/[0.04] hover:border-[#E11D2E] text-xs text-zinc-200 hover:text-white transition-colors"
                        >
                          {link.label}
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div
              data-lenis-prevent
              className="px-4 pb-2 flex gap-1.5 overflow-x-auto no-scrollbar"
            >
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={streaming}
                  onClick={() => sendMessage(prompt)}
                  className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:border-[#E11D2E]/60 hover:text-white text-xs text-zinc-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-3 border-t border-white/[0.08] flex items-center gap-2"
            >
              <input
                type="text"
                aria-label="Message AutoVista Assistant"
                placeholder="Ask about timings, cars, slots, EMI…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="flex-1 h-10 rounded-lg bg-[#0B0B0F] border border-white/12 px-3 text-sm text-white placeholder:text-zinc-500 focus-visible:outline-none focus-visible:border-[#E11D2E]"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                aria-label="Send message"
                className="h-10 w-10 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Minimize AutoVista Assistant' : 'Open AutoVista Assistant'}
        className="h-13 px-5 rounded-full bg-[#E11D2E] hover:bg-[#C81726] text-white shadow-[0_12px_32px_-8px_rgba(225,29,46,0.75)] inline-flex items-center gap-2.5 text-sm font-medium transition-transform hover:-translate-y-0.5 cursor-pointer"
      >
        {open ? <X className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
        <span className="hidden sm:inline whitespace-nowrap">AutoVista Assistant</span>
      </button>
    </div>
  );
}
