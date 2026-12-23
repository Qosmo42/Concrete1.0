import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Send,
  Plus,
  Trash2,
  Star,
  FileText,
  AlertCircle,
  MessageSquare,
  Eraser,
  Copy,
  Check,
  PanelLeft,
  Pencil,
  X,
} from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import {
  askDocuments,
  clearConversationMessages,
  deleteConversation,
  getConversationMessages,
  listConversations,
  renameConversation,
  toggleMessageFavourite as toggleMsgFavourite,
} from '../services/chatService';
import { listDocuments } from '../services/documentService';
import { formatRelativeTime } from '../lib/format';
import type {
  ChatStudyMode,
  ConversationRecord,
  DocumentRecord,
  MessageRecord,
} from '../types';

const STUDY_MODES: Array<{ value: ChatStudyMode; label: string; placeholder: string }> = [
  { value: 'ask', label: 'Ask', placeholder: 'Ask a question about your selected documents...' },
  { value: 'summarize', label: 'Summarize', placeholder: 'Which chapter or topic should I summarize?' },
  { value: 'key_points', label: 'Key points', placeholder: 'Extract key points about...' },
  { value: 'explain_simple', label: 'Simple explanation', placeholder: 'Which concept should I explain simply?' },
  { value: 'revision_questions', label: 'Revision questions', placeholder: 'Topic for revision questions...' },
  { value: 'flashcards', label: 'Flashcards', placeholder: 'Topic to turn into flashcards...' },
  { value: 'examples', label: 'Examples', placeholder: 'Concept you want examples for...' },
];

export function ChatPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialDocParam = searchParams.get('doc');
  const initialConvParam = searchParams.get('conversation');

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [readyDocs, setReadyDocs] = useState<DocumentRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvParam);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(
    initialDocParam ? [initialDocParam] : []
  );
  const [mode, setMode] = useState<ChatStudyMode>('ask');
  const [input, setInput] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);

  const [confirmClear, setConfirmClear] = useState(false);
  const [convToDelete, setConvToDelete] = useState<ConversationRecord | null>(null);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');

  const endRef = useRef<HTMLDivElement>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [convList, docList] = await Promise.all([
        listConversations(),
        listDocuments({ status: 'ready', limit: 100 }),
      ]);
      setConversations(convList);
      setReadyDocs(docList);
      if (initialDocParam) {
        const exists = docList.some((d) => d.documentId === initialDocParam);
        if (exists) setSelectedDocIds([initialDocParam]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat workspace.');
    } finally {
      setLoadingInit(false);
    }
  }, [initialDocParam]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadConversation = useCallback(async (convId: string) => {
    setLoadingMsgs(true);
    setError('');
    try {
      const res = await getConversationMessages(convId);
      setActiveConvId(convId);
      setMessages(res.messages);
      if (res.conversation.documentIds?.length > 0) {
        setSelectedDocIds(res.conversation.documentIds);
      }
      setShowSidebarMobile(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load conversation.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (initialConvParam) {
      void loadConversation(initialConvParam);
    }
  }, [initialConvParam, loadConversation]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const startNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setError('');
    setShowSidebarMobile(false);
  };

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSend = async (e?: React.FormEvent, presetQuestion?: string) => {
    e?.preventDefault();
    const question = (presetQuestion ?? input).trim();
    if (!question || sending) return;

    setError('');
    setSending(true);
    const savedInput = input;
    if (!presetQuestion) setInput('');

    try {
      const res = await askDocuments({
        conversationId: activeConvId || undefined,
        question,
        documentIds: selectedDocIds,
        mode,
      });

      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);

      const convList = await listConversations();
      setConversations(convList);
    } catch (err) {
      if (!presetQuestion) setInput(savedInput);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to get an AI response right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent, convId: string) => {
    e.preventDefault();
    const trimmed = editingConvTitle.trim();
    if (!trimmed) return;
    try {
      const updated = await renameConversation(convId, trimmed);
      setConversations((prev) =>
        prev.map((c) => (c.conversationId === convId ? updated : c))
      );
      setEditingConvId(null);
      showToast('Conversation renamed', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not rename conversation.', 'error');
    }
  };

  const handleClearMessages = async () => {
    if (!activeConvId) return;
    try {
      await clearConversationMessages(activeConvId);
      setMessages([]);
      setConfirmClear(false);
      showToast('Conversation cleared', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear conversation.', 'error');
    }
  };

  const handleDeleteConversation = async () => {
    if (!convToDelete) return;
    try {
      await deleteConversation(convToDelete.conversationId);
      setConversations((prev) =>
        prev.filter((c) => c.conversationId !== convToDelete.conversationId)
      );
      if (activeConvId === convToDelete.conversationId) {
        setActiveConvId(null);
        setMessages([]);
      }
      setConvToDelete(null);
      showToast('Conversation deleted', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete conversation.', 'error');
    }
  };

  const toggleMessageFavourite = async (msg: MessageRecord) => {
    try {
      const updated = await toggleMsgFavourite(msg.messageId, !msg.isFavourite);
      setMessages((prev) =>
        prev.map((m) => (m.messageId === msg.messageId ? updated : m))
      );
      showToast(
        updated.isFavourite ? 'Saved AI response to favourites' : 'Removed from favourites',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favourite.', 'error');
    }
  };

  const copyMessage = async (msg: MessageRecord) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.messageId);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast('Unable to copy text to clipboard.', 'error');
    }
  };

  const currentModeConfig = STUDY_MODES.find((m) => m.value === mode) ?? STUDY_MODES[0];

  const historySidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 p-3 dark:border-slate-800">
        <button
          type="button"
          onClick={startNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New conversation
        </button>
      </div>

      {/* Document scope selector */}
      <div className="border-b border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-[#172554] dark:text-slate-200">
            Document scope
          </p>
          {selectedDocIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedDocIds([])}
              className="text-xs text-[#2563EB] hover:underline dark:text-blue-400"
            >
              Use all
            </button>
          )}
        </div>
        {readyDocs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            No processed PDFs yet.{' '}
            <Link to="/vault?upload=1" className="text-[#2563EB] hover:underline">
              Upload one
            </Link>
          </p>
        ) : (
          <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
            {readyDocs.map((doc) => {
              const checked = selectedDocIds.includes(doc.documentId);
              return (
                <label
                  key={doc.documentId}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDocSelection(doc.documentId)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="truncate">{doc.title}</span>
                </label>
              );
            })}
          </div>
        )}
        <p className="mt-1.5 text-[11px] text-slate-400">
          {selectedDocIds.length === 0
            ? `Searching all ${readyDocs.length} ready document${readyDocs.length === 1 ? '' : 's'}`
            : `Scoped to ${selectedDocIds.length} selected document${selectedDocIds.length === 1 ? '' : 's'}`}
        </p>
      </div>

      {/* History list */}
      <div className="flex-1 overflow-y-auto p-3">
        <p className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">History</p>
        {loadingInit ? (
          <div className="mt-2 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <p className="mt-3 px-1 text-xs text-slate-400">No conversations yet.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {conversations.map((conv) => (
              <li
                key={conv.conversationId}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  activeConvId === conv.conversationId
                    ? 'bg-blue-50 text-[#172554] dark:bg-blue-950/50 dark:text-blue-200'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {editingConvId === conv.conversationId ? (
                  <form
                    onSubmit={(e) => void handleRenameSubmit(e, conv.conversationId)}
                    className="flex flex-1 items-center gap-1"
                  >
                    <input
                      type="text"
                      value={editingConvTitle}
                      onChange={(e) => setEditingConvTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingConvId(null);
                      }}
                      autoFocus
                      maxLength={120}
                      aria-label="New conversation title"
                      className="min-w-0 flex-1 rounded border border-blue-400 bg-white px-2 py-1 text-xs text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Save conversation name"
                      className="shrink-0 rounded p-1 text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingConvId(null)}
                      aria-label="Cancel rename"
                      className="shrink-0 rounded p-1 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void loadConversation(conv.conversationId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium">{conv.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {formatRelativeTime(conv.updatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingConvId(conv.conversationId);
                        setEditingConvTitle(conv.title);
                      }}
                      aria-label={`Rename conversation ${conv.title}`}
                      className="shrink-0 rounded p-1 text-slate-400 opacity-70 hover:text-[#2563EB] group-hover:opacity-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConvToDelete(conv)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className="shrink-0 rounded p-1 text-slate-400 opacity-70 hover:text-red-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <AppLayout title="AI Chat">
      <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Desktop left panel */}
        <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-[#F4F7FB]/50 md:block dark:border-slate-800 dark:bg-slate-950/40">
          {historySidebar}
        </aside>

        {/* Mobile overlay panel */}
        {showSidebarMobile && (
          <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
            <div className="fixed inset-0 bg-slate-900/50" onClick={() => setShowSidebarMobile(false)} />
            <aside className="relative z-10 h-full w-72 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              {historySidebar}
            </aside>
          </div>
        )}

        {/* Chat main pane */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Chat sub-header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSidebarMobile(true)}
                aria-label="Open chat history and document scope"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 md:hidden dark:border-slate-700 dark:text-slate-200"
              >
                <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
                History
              </button>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Grounded in your PDF documents
              </span>
            </div>
            {activeConvId && messages.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                Clear messages
              </button>
            )}
          </div>

          {/* Messages scroll area */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-6 sm:px-6">
            {loadingMsgs ? (
              <div className="space-y-4">
                <div className="h-14 w-2/3 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-24 w-5/6 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center text-center">
                <MessageSquare className="h-9 w-9 text-[#2563EB]/70 dark:text-blue-400" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-semibold text-[#172554] dark:text-white">
                  Ask BrainVault Assistant
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                  Every answer pulls passages strictly from your selected PDFs and lists the document name and page reference.
                </p>
                {readyDocs.length > 0 ? (
                  <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                    {[
                      { label: 'Summarize the main arguments', m: 'summarize' as ChatStudyMode },
                      { label: 'Extract the most important key points', m: 'key_points' as ChatStudyMode },
                      { label: 'Generate 6 revision questions', m: 'revision_questions' as ChatStudyMode },
                      { label: 'Create study flashcards from these files', m: 'flashcards' as ChatStudyMode },
                    ].map((prompt) => (
                      <button
                        key={prompt.label}
                        type="button"
                        onClick={() => {
                          setMode(prompt.m);
                          void handleSend(undefined, prompt.label);
                        }}
                        className="rounded-lg border border-slate-200 bg-[#F4F7FB] px-3.5 py-2.5 text-left text-xs font-medium text-[#172554] transition-colors hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-700"
                      >
                        {prompt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <Link
                    to="/vault?upload=1"
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    Upload a PDF to begin
                  </Link>
                )}
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.messageId}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[82%] rounded-xl bg-[#172554] px-4 py-3 text-sm leading-relaxed text-white">
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="max-w-[90%] rounded-xl border border-slate-200 bg-[#F4F7FB] px-5 py-4 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
                      <div className="bv-markdown">
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>

                      {/* Real source citations */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                          <p className="text-xs font-semibold text-[#172554] dark:text-slate-200">
                            Sources referenced
                          </p>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {msg.sources.map((src, idx) => (
                              <Link
                                key={`${msg.messageId}-src-${idx}`}
                                to={`/vault/${encodeURIComponent(src.documentId)}?page=${src.pageNumber}`}
                                className="block rounded-lg border border-slate-200 bg-white p-2.5 text-xs transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-600"
                              >
                                <div className="flex items-center gap-1.5 font-medium text-[#172554] dark:text-slate-200">
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                                  <span className="truncate">
                                    [{idx + 1}] {src.documentTitle}
                                  </span>
                                  <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                                    p.{src.pageNumber}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                  {src.excerpt}
                                </p>
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Message actions */}
                      <div className="mt-3 flex items-center gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => void toggleMessageFavourite(msg)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium hover:bg-slate-200/60 dark:hover:bg-slate-800 ${
                            msg.isFavourite
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            fill={msg.isFavourite ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                          {msg.isFavourite ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyMessage(msg)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          {copiedId === msg.messageId ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#F4F7FB] px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
                  <span>Searching your documents and drafting answer...</span>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-4 mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Study mode bar & input */}
          <div className="border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {STUDY_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMode(m.value)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    mode === m.value
                      ? 'bg-[#172554] text-white dark:bg-blue-600'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSend} className="flex items-end gap-2">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={currentModeConfig.placeholder}
                aria-label="Ask BrainVault Assistant"
                className="max-h-36 min-h-[42px] flex-1 resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear conversation messages?"
        description="This removes all messages inside this conversation while keeping the conversation thread."
        confirmLabel="Clear messages"
        destructive
        onConfirm={handleClearMessages}
        onCancel={() => setConfirmClear(false)}
      />

      <ConfirmDialog
        open={Boolean(convToDelete)}
        title="Delete conversation?"
        description={`This will permanently delete "${convToDelete?.title ?? ''}" and all of its messages.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteConversation}
        onCancel={() => setConvToDelete(null)}
      />
    </AppLayout>
  );
}
