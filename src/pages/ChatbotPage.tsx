import { useEffect, useRef, useState } from 'react';
import { Send, LifeBuoy } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { api, extractErrorMessage } from '../services/api';
import { Toast, ToastMessage } from '../components/ui/Toast';

interface ChatMsg {
  id: number;
  sender: 'user' | 'assistant';
  message: string;
  intent: string;
  escalated: number;
  created_at: string;
}

const QUICK_PROMPTS = [
  'What is my application status?',
  'What are the application deadlines?',
  'What programs do you offer?',
  'Tell me about scholarships and fee waivers',
  'What documents are required?',
];

export function ChatbotPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get<ChatMsg[]>('/engagement/chatbot/history')
      .then((res) => setMessages(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendQuery = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setInput('');
    const optimistic: ChatMsg = {
      id: Date.now(),
      sender: 'user',
      message: clean,
      intent: 'query',
      escalated: 0,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const { data } = await api.post<{ reply: ChatMsg }>('/engagement/chatbot/ask', { message: clean });
      setMessages((prev) => [...prev, data.reply]);
      if (data.reply.escalated) {
        setToast({ type: 'success', text: 'Escalated to the Admissions Office.' });
      }
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <DashboardLayout title="Admissions FAQ Assistant">
      <div className="max-w-4xl flex flex-col h-[calc(100vh-11rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Automated Admissions Desk</h2>
            <p className="text-xs text-slate-500">Connected live to SQLite programs, deadlines, scholarships, and your application status.</p>
          </div>
          <button
            onClick={() => sendQuery('Please escalate me to a human advisor')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40"
          >
            <LifeBuoy className="w-3.5 h-3.5" />
            Request Human Advisor
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="text-sm text-slate-500 text-center py-8">
              Ask a question below about programs, deadlines, scholarships, or your current application status.
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[80%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                }`}
              >
                {m.message}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 bg-slate-50 dark:bg-slate-900">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              onClick={() => sendQuery(q)}
              className="px-3 py-1 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuery(input);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about deadlines, requirements, scholarships, or application status..."
            className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
