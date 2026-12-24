import React, { useRef, useState } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { MENTOR_STARTER_PROMPTS } from '../shared/samples.ts';
import type { ChatMessage, SupportedLanguage } from '../shared/types.ts';

interface MentorChatPanelProps {
  language: SupportedLanguage;
  hasCode: boolean;
  messages: ChatMessage[];
  isLoading: boolean;
  onSendMessage: (question: string) => void;
  onClearChat: () => void;
  onSelectLine: (lineNumber: number) => void;
}

export const MentorChatPanel: React.FC<MentorChatPanelProps> = ({
  language,
  hasCode,
  messages,
  isLoading,
  onSendMessage,
  onClearChat,
  onSelectLine,
}) => {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const submitQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    setInput('');
    onSendMessage(trimmed);
    requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuestion(input);
  };

  return (
    <div className="flex h-full min-h-[430px] flex-col justify-between p-5">
      {/* Context Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <h3 className="font-display text-sm font-bold text-white">
            Interactive AI Coding Mentor
          </h3>
          <p className="text-xs text-slate-400">
            {hasCode
              ? `Synced with your current ${language} code in the editor`
              : `Ask anything about ${language} or paste code in the editor for line-specific help`}
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            aria-label="Clear mentor conversation"
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Chat
          </button>
        )}
      </div>

      {/* Message Thread */}
      <div className="my-4 max-h-[340px] flex-1 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="space-y-4 py-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquare className="h-4 w-4 text-violet-300" aria-hidden="true" />
                Ask your coding companion anything
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                No question is too basic. Ask why a line exists, what happens if you change a
                number, or ask FIXORA to explain a tricky loop step by step.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-400">Try a starter question:</div>
              <div className="flex flex-wrap gap-2">
                {MENTOR_STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => submitQuestion(prompt)}
                    className="rounded-lg border border-white/10 bg-[#08080F] px-3 py-1.5 text-left text-xs text-slate-300 transition-colors hover:border-violet-400/50 hover:bg-violet-500/15 hover:text-white cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl border p-3.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-8 border-violet-500/35 bg-violet-500/12 text-slate-100'
                  : 'mr-4 border-white/10 bg-[#08080F] text-slate-200'
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-white">
                  {msg.role === 'user' ? 'You' : 'FIXORA'}
                </span>
                <span className="font-mono tabular-nums">{msg.timestamp}</span>
              </div>
              <p className="whitespace-pre-wrap">{msg.content}</p>
              {msg.related_lines && msg.related_lines.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-2 text-xs">
                  <span className="text-slate-400">Jump to:</span>
                  {msg.related_lines.map((lineNum) => (
                    <button
                      key={lineNum}
                      type="button"
                      onClick={() => onSelectLine(lineNum)}
                      className="font-mono font-semibold text-violet-300 hover:underline tabular-nums cursor-pointer"
                    >
                      Line {lineNum}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {isLoading && (
          <div className="mr-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs text-slate-300">
            FIXORA is reading your code and thinking...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-white/[0.08] pt-3"
      >
        <label htmlFor="mentor-question-input" className="sr-only">
          Ask FIXORA a question
        </label>
        <input
          id="mentor-question-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a follow-up question about your code..."
          className="flex-1 rounded-lg border border-white/10 bg-[#07070D] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          aria-label="Send question to AI Mentor"
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          Ask
        </button>
      </form>
    </div>
  );
};
