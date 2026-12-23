"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { io, type Socket } from "socket.io-client";
import { Hash, Loader2, MessageSquare, RotateCcw, SendHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth-context";
import { api, ApiError, getAccessToken } from "@/lib/api";
import {
  DEFAULT_ROOMS,
  describeRoom,
  formatMessageTime,
  loadRecentRooms,
  mergeMessage,
  messageFormSchema,
  normalizeRoomId,
  saveRecentRooms,
  type MessageFormValues,
} from "@/lib/chat";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/types/api";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";
const TYPING_IDLE_MS = 2000;
const TYPING_EXPIRE_MS = 4000;

type ConnectionState = "connecting" | "live" | "offline";

interface TypingPayload {
  roomId: string;
  userId: string;
  name: string;
  isTyping: boolean;
}

const CONNECTION_COPY: Record<ConnectionState, { label: string; variant: "success" | "warning" | "secondary" }> = {
  live: { label: "Live", variant: "success" },
  connecting: { label: "Connecting…", variant: "secondary" },
  offline: { label: "Offline · sending via REST", variant: "warning" },
};

export function MessagesView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomId = normalizeRoomId(searchParams.get("room"));
  const { user, isLoading: authLoading, isAuthenticated } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [recentRooms, setRecentRooms] = useState<string[]>([]);
  const [resyncKey, setResyncKey] = useState(0);

  const socketRef = useRef<Socket | null>(null);
  const activeRoomRef = useRef(roomId);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingSentRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);
  const typingExpiryRef = useRef<Map<string, number>>(new Map());

  // --- Auth guard -----------------------------------------------------------
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(`/messages?room=${roomId}`)}`);
    }
  }, [authLoading, isAuthenticated, roomId, router]);

  // --- Recent rooms (per-browser convenience) -------------------------------
  useEffect(() => {
    setRecentRooms(loadRecentRooms());
  }, []);

  useEffect(() => {
    if (DEFAULT_ROOMS.some((r) => r.id === roomId)) return;
    setRecentRooms((prev) => {
      const next = [roomId, ...prev.filter((id) => id !== roomId)].slice(0, 8);
      saveRecentRooms(next);
      return next;
    });
  }, [roomId]);

  const rooms = useMemo(() => {
    const ids = [...DEFAULT_ROOMS.map((r) => r.id), ...recentRooms];
    if (!ids.includes(roomId)) ids.push(roomId);
    return Array.from(new Set(ids)).map(describeRoom);
  }, [recentRooms, roomId]);

  // --- Socket lifecycle (one connection per signed-in user) ------------------
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;

    const socket = io(SOCKET_URL, {
      auth: (cb) => cb({ token: getAccessToken() ?? "" }),
      transports: ["websocket", "polling"],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;
    setConnection("connecting");

    let refreshAttempted = false;
    let hasConnected = false;

    socket.on("connect", () => {
      setConnection("live");
      refreshAttempted = false;
      socket.emit("chat:join", { roomId: activeRoomRef.current });
      // After a reconnect, re-pull history so messages sent while offline appear.
      if (hasConnected) setResyncKey((k) => k + 1);
      hasConnected = true;
    });

    socket.on("disconnect", () => setConnection("offline"));

    socket.on("connect_error", async (err: Error) => {
      setConnection("offline");
      // The server rejects expired access tokens in its handshake middleware and the
      // client will not retry on its own; refresh via the API client once, then reconnect.
      if (!refreshAttempted && /token|auth/i.test(err.message)) {
        refreshAttempted = true;
        try {
          await api.get("/auth/me");
          socket.connect();
        } catch {
          // Session is gone; the auth guard will redirect.
        }
      }
    });

    socket.on("chat:message", (message: ChatMessage) => {
      if (message?.roomId === activeRoomRef.current) {
        setMessages((prev) => mergeMessage(prev, message));
      }
    });

    socket.on("chat:typing", (payload: TypingPayload) => {
      if (!payload || payload.roomId !== activeRoomRef.current || payload.userId === userId) return;
      const timers = typingExpiryRef.current;
      const existing = timers.get(payload.userId);
      if (existing) window.clearTimeout(existing);

      if (payload.isTyping) {
        setTypingUsers((prev) => ({ ...prev, [payload.userId]: payload.name }));
        timers.set(
          payload.userId,
          window.setTimeout(() => {
            setTypingUsers(({ [payload.userId]: _removed, ...rest }) => rest);
            timers.delete(payload.userId);
          }, TYPING_EXPIRE_MS)
        );
      } else {
        timers.delete(payload.userId);
        setTypingUsers(({ [payload.userId]: _removed, ...rest }) => rest);
      }
    });

    const expiryTimers = typingExpiryRef.current;
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      expiryTimers.forEach((t) => window.clearTimeout(t));
      expiryTimers.clear();
    };
  }, [userId]);

  // --- Room switching: leave the old room, join the new one -----------------
  useEffect(() => {
    const previous = activeRoomRef.current;
    activeRoomRef.current = roomId;
    const socket = socketRef.current;
    if (socket?.connected && previous !== roomId) {
      socket.emit("chat:leave", { roomId: previous });
      socket.emit("chat:join", { roomId });
    }
    typingSentRef.current = false;
    typingExpiryRef.current.forEach((t) => window.clearTimeout(t));
    typingExpiryRef.current.clear();
    setTypingUsers({});
    setSendError(null);
  }, [roomId]);

  // --- History via REST ------------------------------------------------------
  const loadHistory = useCallback(
    async (signal: { cancelled: boolean }) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const history = await api.get<ChatMessage[]>(`/messages/${encodeURIComponent(roomId)}`);
        if (!signal.cancelled) setMessages(history);
      } catch (err) {
        if (!signal.cancelled) {
          setHistoryError(err instanceof ApiError ? err.message : "Could not load messages.");
        }
      } finally {
        if (!signal.cancelled) setHistoryLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    if (!userId) return;
    const signal = { cancelled: false };
    setMessages([]);
    void loadHistory(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [userId, loadHistory, resyncKey]);

  // Keep the thread pinned to the newest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, historyLoading]);

  // --- Composer --------------------------------------------------------------
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MessageFormValues>({
    resolver: zodResolver(messageFormSchema),
    defaultValues: { content: "" },
  });

  const emitTyping = useCallback(
    (isTyping: boolean) => {
      const socket = socketRef.current;
      if (!socket?.connected || !user) return;
      socket.emit("chat:typing", { roomId: activeRoomRef.current, isTyping, name: user.name });
      typingSentRef.current = isTyping;
    },
    [user]
  );

  function handleTyping() {
    if (!typingSentRef.current) emitTyping(true);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => emitTyping(false), TYPING_IDLE_MS);
  }

  useEffect(
    () => () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    },
    []
  );

  async function onSend({ content }: MessageFormValues) {
    setSendError(null);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    if (typingSentRef.current) emitTyping(false);

    const socket = socketRef.current;
    try {
      if (socket?.connected) {
        socket.emit("chat:message", { roomId, content });
      } else {
        // REST fallback when the socket is down; append the persisted message ourselves.
        const saved = await api.post<ChatMessage>(`/messages/${encodeURIComponent(roomId)}`, { content });
        setMessages((prev) => mergeMessage(prev, saved));
      }
      reset({ content: "" });
    } catch (err) {
      setSendError(err instanceof ApiError ? err.message : "Message failed to send. Try again.");
    }
  }

  function selectRoom(id: string) {
    if (id === roomId) return;
    router.replace(`/messages?room=${encodeURIComponent(id)}`, { scroll: false });
  }

  if (authLoading || !user) {
    return (
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-6 lg:grid-cols-[280px_1fr] lg:px-8">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  const activeRoom = describeRoom(roomId);
  const typingNames = Object.values(typingUsers);
  const status = CONNECTION_COPY[connection];
  const contentField = register("content", { onChange: handleTyping });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">Messages</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Talk to sellers and support. Conversations are saved to your account.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        {/* Room switcher */}
        <Card className="h-fit p-2">
          <nav aria-label="Chat rooms">
            <p className="px-2 pb-2 pt-1 text-xs font-medium uppercase tracking-wide text-[var(--ink-secondary)]">
              Rooms
            </p>
            <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
              {rooms.map((room) => {
                const active = room.id === roomId;
                return (
                  <li key={room.id} className="shrink-0 lg:shrink">
                    <button
                      type="button"
                      onClick={() => selectRoom(room.id)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                        active
                          ? "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                          : "border-transparent hover:bg-[var(--bg-canvas)]"
                      )}
                    >
                      <Hash
                        className={cn(
                          "mt-0.5 h-4 w-4 shrink-0",
                          active ? "text-[var(--accent-primary)]" : "text-[var(--ink-secondary)]"
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-[var(--ink-primary)]">
                          {room.label}
                        </span>
                        <span className="hidden truncate text-xs text-[var(--ink-secondary)] lg:block">
                          {room.description}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </Card>

        {/* Active thread */}
        <Card className="flex h-[calc(100vh-14rem)] min-h-[480px] flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[var(--ink-primary)]">{activeRoom.label}</h2>
              <p className="truncate font-mono text-xs text-[var(--ink-secondary)]">{roomId}</p>
            </div>
            <Badge variant={status.variant} aria-live="polite">
              {status.label}
            </Badge>
          </div>

          <div
            ref={scrollRef}
            role="log"
            aria-label={`Messages in ${activeRoom.label}`}
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-canvas)] px-4 py-4"
          >
            {historyLoading && messages.length === 0 && (
              <div className="space-y-3">
                <Skeleton className="h-12 w-2/3" />
                <Skeleton className="ml-auto h-12 w-1/2" />
                <Skeleton className="h-12 w-3/5" />
              </div>
            )}

            {!historyLoading && historyError && (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm text-[var(--accent-danger)]">{historyError}</p>
                <Button variant="outline" size="sm" onClick={() => setResyncKey((k) => k + 1)}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
              </div>
            )}

            {!historyLoading && !historyError && messages.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-16 text-center text-[var(--ink-secondary)]">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
                <p className="text-sm">No messages yet. Start the conversation.</p>
              </div>
            )}

            {messages.map((message) => {
              const mine = message.senderId === user.id;
              const staff = message.sender?.role === "SELLER" || message.sender?.role === "ADMIN";
              return (
                <div key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className="max-w-[80%] space-y-1">
                    <div
                      className={cn(
                        "flex items-center gap-2 text-xs text-[var(--ink-secondary)]",
                        mine && "justify-end"
                      )}
                    >
                      <span className="font-medium text-[var(--ink-primary)]">
                        {mine ? "You" : message.sender?.name ?? "Unknown"}
                      </span>
                      {!mine && staff && (
                        <Badge variant="success" className="px-1.5 py-0 text-[10px]">
                          {message.sender.role === "ADMIN" ? "Admin" : "Seller"}
                        </Badge>
                      )}
                      <time dateTime={message.createdAt} className="font-mono tabular-nums">
                        {formatMessageTime(message.createdAt)}
                      </time>
                    </div>
                    <p
                      className={cn(
                        "whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm",
                        mine
                          ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                          : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                      )}
                    >
                      {message.content}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="h-6 px-4 text-xs text-[var(--ink-secondary)]" aria-live="polite">
            {typingNames.length > 0 &&
              `${typingNames.slice(0, 2).join(", ")}${typingNames.length > 2 ? " and others" : ""} ${
                typingNames.length === 1 ? "is" : "are"
              } typing…`}
          </div>

          <form
            onSubmit={handleSubmit(onSend)}
            noValidate
            className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
          >
            <Label htmlFor="message-content" className="sr-only">
              Message
            </Label>
            <div className="flex items-end gap-2">
              <textarea
                id="message-content"
                rows={2}
                placeholder={`Message ${activeRoom.label}`}
                aria-invalid={Boolean(errors.content)}
                aria-describedby={errors.content || sendError ? "message-content-error" : undefined}
                className="flex max-h-40 min-h-[44px] w-full resize-y rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                {...contentField}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSubmit(onSend)();
                  }
                }}
              />
              <Button type="submit" disabled={isSubmitting} aria-label="Send message">
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <SendHorizontal className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Send</span>
              </Button>
            </div>
            {(errors.content || sendError) && (
              <p id="message-content-error" role="alert" className="mt-1.5 text-xs text-[var(--accent-danger)]">
                {errors.content?.message ?? sendError}
              </p>
            )}
            <p className="mt-1.5 text-[11px] text-[var(--ink-secondary)]">
              Enter to send · Shift + Enter for a new line
            </p>
          </form>
        </Card>
      </div>
    </div>
  );
}
