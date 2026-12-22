import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Clock, MapPin, MessageSquare, Phone, Send, Sparkles } from 'lucide-react';
import { SHOWROOM_EASE } from '../components/ui/motion.tsx';
import { askShowroomAssistant } from '../lib/assistant-engine.ts';
import { Link, usePageMeta } from '../lib/router.tsx';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { ChatActionLink, ChatMessage } from '../types/index.ts';

interface ExtendedChatMessage extends ChatMessage {
  toolUsed?: string;
}

const PROMPT_GROUPS = [
  {
    title: 'Showroom & Timings',
    prompts: [
      'What are your showroom timings?',
      'Where is the showroom located?',
      'What is your 7-day return policy?',
      'Explain your 210-point inspection',
    ],
  },
  {
    title: 'Live Inventory',
    prompts: [
      'Give me an overview of all cars',
      'Show SUVs under $35k',
      'Do you have any Ford pickups?',
      'Tell me about AV-011',
    ],
  },
  {
    title: 'Booking & Financing',
    prompts: [
      'Check open slots tomorrow',
      'Calculate EMI for $45000',
      'What documents are required for financing?',
      'How do I book a test drive?',
    ],
  },
];

export function ChatPage() {
  usePageMeta(
    'Showroom Chatbot – AutoVista Motors',
    'Chat live with the AutoVista Motors concierge about showroom timings, location, policies, live inventory, financing, and test drive slots.',
  );

  const { allCars, showroomInfo, getEffectiveStatus } = useVehicleMedia();
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ExtendedChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Welcome to ${showroomInfo.name}. I read live data directly from our showroom database—ask me about opening hours, address, policies, financing, test drive slots, or any car in stock.`,
      timestamp: new Date().toISOString(),
      links: [
        { label: 'Explore MCP Services', href: '/services' },
        { label: 'Browse Inventory', href: '/cars' },
      ],
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const appendAssistantReply = (content: string, links: ChatActionLink[], toolUsed?: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        content,
        links,
        toolUsed,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    const userMsg: ExtendedChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const reply = await askShowroomAssistant(text, nextHistory, {
        allCars,
        showroomInfo,
        getEffectiveStatus,
      });
      appendAssistantReply(reply.content, reply.links, reply.toolUsed);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pt-26 pb-16 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar: Prompt starters & live showroom snapshot (below chat on mobile) */}
        <aside className="order-2 lg:order-1 lg:col-span-4 space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#E11D2E]">AutoVista Concierge</p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white">
              Showroom Chatbot
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Ask anything about our showroom, timings, policies, financing, or live{' '}
              <span className="tabular-nums text-zinc-200">{allCars.length}-vehicle</span> stock.
            </p>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3 text-sm">
            <h2 className="font-display text-sm font-semibold text-white">Live Showroom Info</h2>
            <p className="flex items-start gap-2.5 text-zinc-300">
              <Clock className="h-4 w-4 text-[#E11D2E] mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                {showroomInfo.hoursWeekday}
                <br />
                {showroomInfo.hoursSunday}
              </span>
            </p>
            <p className="flex items-start gap-2.5 text-zinc-300">
              <MapPin className="h-4 w-4 text-[#E11D2E] mt-0.5 shrink-0" aria-hidden="true" />
              <span>{showroomInfo.address}</span>
            </p>
            <p className="flex items-center gap-2.5 text-zinc-300 tabular-nums">
              <Phone className="h-4 w-4 text-[#E11D2E] shrink-0" aria-hidden="true" />
              <span>{showroomInfo.phone}</span>
            </p>
            <div className="pt-2 border-t border-white/[0.08]">
              <Link
                href="/services"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:text-white transition-colors"
              >
                Open separate MCP Services page
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-4">
            {PROMPT_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <h2 className="text-xs font-medium text-zinc-400">{group.title}</h2>
                <div className="flex flex-col gap-1.5">
                  {group.prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => handleSend(prompt)}
                      className="text-left px-3 py-2 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:border-[#E11D2E]/60 hover:bg-white/[0.05] text-xs text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Chat Thread (first on mobile for immediate interaction) */}
        <section
          aria-label="Showroom Chatbot Conversation"
          className="order-1 lg:order-2 lg:col-span-8 glass-panel rounded-2xl flex flex-col h-[68svh] min-h-[420px] lg:h-[calc(100vh-10rem)] lg:min-h-[540px] max-h-[780px] overflow-hidden"
        >
          <header className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-[#E11D2E]/15 border border-[#E11D2E]/35 flex items-center justify-center shrink-0">
                <MessageSquare className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  AutoVista Live Concierge
                </h2>
                <p className="text-xs text-zinc-400">
                  Connected to inventory, showroom info, calendar & calculator
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: `welcome-${Date.now()}`,
                    role: 'assistant',
                    content: `Conversation cleared. Ask me anything about ${showroomInfo.name}, timings, financing, test drives, or our ${allCars.length} vehicles.`,
                    timestamp: new Date().toISOString(),
                  },
                ])
              }
              className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              New chat
            </button>
          </header>

          <div
            ref={scrollRef}
            data-lenis-prevent
            className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5"
          >
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: SHOWROOM_EASE }}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-[#E11D2E] text-white'
                      : 'bg-white/[0.05] text-zinc-100 border border-white/[0.08]'
                  }`}
                >
                  {msg.content}
                </div>
                {msg.toolUsed && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-zinc-500">
                    <Sparkles className="h-3 w-3 text-[#E11D2E]/80" aria-hidden="true" />
                    Source: {msg.toolUsed}
                  </p>
                )}
                {msg.links && msg.links.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2 max-w-[88%]">
                    {msg.links.map((link) => (
                      <Link
                        key={link.href + link.label}
                        href={link.href}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:border-[#E11D2E] text-xs text-zinc-200 hover:text-white transition-colors"
                      >
                        {link.label}
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                )}
              </motion.div>
            ))}
            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl px-4 py-3 text-sm text-zinc-400 bg-white/[0.04] border border-white/[0.06]">
                  Reading live showroom database…
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-4 border-t border-white/[0.08] flex items-center gap-2.5 bg-[#0B0B0F]/60"
          >
            <input
              type="text"
              aria-label="Ask the AutoVista showroom chatbot"
              placeholder="Ask about showroom timing, location, cars, slots, or EMI…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 h-12 rounded-xl bg-[#0B0B0F] border border-white/12 px-4 text-sm text-white placeholder:text-zinc-500 focus-visible:outline-none focus-visible:border-[#E11D2E]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="h-12 px-5 rounded-xl bg-[#E11D2E] hover:bg-[#C81726] disabled:opacity-40 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
