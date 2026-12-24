/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import type { PresenceEntry, RealtimeEvent } from "../api/types";
import { useAuth } from "../auth/context";

type Listener = (event: RealtimeEvent) => void;

interface SocketValue {
  connected: boolean;
  presence: readonly PresenceEntry[];
  /** Listen to server `event` messages. Returns an unsubscribe function. */
  subscribe: (listener: Listener) => () => void;
  /** Join a ticket room (while it is open). Returns a leave function. */
  watchTicket: (ticketId: string) => () => void;
}

const noop = () => undefined;
const SocketContext = createContext<SocketValue>({
  connected: false,
  presence: [],
  subscribe: () => noop,
  watchTicket: () => noop,
});

/** Connects only for signed-in users with workspace access; the session cookie authenticates the socket. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { status, hasAccess, user } = useAuth();
  const enabled = status === "authenticated" && hasAccess;
  const userId = user?.id ?? null;
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState<readonly PresenceEntry[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const listeners = useRef(new Set<Listener>());
  const watched = useRef(new Map<string, number>());

  useEffect(() => {
    if (!enabled) return;
    const socket = io({ withCredentials: true });
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnected(true);
      for (const id of watched.current.keys()) socket.emit("ticket:subscribe", id);
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("presence", (list: PresenceEntry[]) => setPresence(Array.isArray(list) ? list : []));
    socket.on("event", (event: RealtimeEvent) => {
      for (const l of listeners.current) l(event);
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
      setPresence([]);
    };
  }, [enabled, userId]);

  const subscribe = useCallback((l: Listener) => {
    listeners.current.add(l);
    return () => {
      listeners.current.delete(l);
    };
  }, []);

  const watchTicket = useCallback((ticketId: string) => {
    const n = watched.current.get(ticketId) ?? 0;
    watched.current.set(ticketId, n + 1);
    if (n === 0) socketRef.current?.emit("ticket:subscribe", ticketId);
    return () => {
      const c = (watched.current.get(ticketId) ?? 1) - 1;
      if (c <= 0) {
        watched.current.delete(ticketId);
        socketRef.current?.emit("ticket:unsubscribe", ticketId);
      } else watched.current.set(ticketId, c);
    };
  }, []);

  const value = useMemo(
    () => ({ connected, presence, subscribe, watchTicket }),
    [connected, presence, subscribe, watchTicket],
  );
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export const useSocket = (): SocketValue => useContext(SocketContext);

/** Run `handler` for every realtime event while the component is mounted. */
export function useRealtimeEvents(handler: Listener): void {
  const { subscribe } = useSocket();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}

/** Join a ticket's room while `ticketId` is set. */
export function useWatchTicket(ticketId: string | undefined): void {
  const { watchTicket } = useSocket();
  useEffect(() => (ticketId ? watchTicket(ticketId) : undefined), [ticketId, watchTicket]);
}
