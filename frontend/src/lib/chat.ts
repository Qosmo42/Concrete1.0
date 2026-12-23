import { z } from "zod";
import type { ChatMessage } from "@/types/api";

export const DEFAULT_ROOM_ID = "support-general";

export interface ChatRoom {
  id: string;
  label: string;
  description: string;
}

export const DEFAULT_ROOMS: ChatRoom[] = [
  {
    id: "support-general",
    label: "General support",
    description: "Questions about your account or the store",
  },
  {
    id: "support-orders",
    label: "Orders & delivery",
    description: "Payment, shipping and returns",
  },
  {
    id: "sellers-desk",
    label: "Sellers desk",
    description: "Listings, stock and fulfillment",
  },
];

const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/** Accepts only simple slug-like room ids from the URL; anything else falls back to the default. */
export function normalizeRoomId(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  return ROOM_ID_PATTERN.test(trimmed) ? trimmed : DEFAULT_ROOM_ID;
}

export function describeRoom(roomId: string): ChatRoom {
  const known = DEFAULT_ROOMS.find((room) => room.id === roomId);
  if (known) return known;
  if (roomId.startsWith("product-")) {
    return {
      id: roomId,
      label: "Product chat",
      description: `Listing ${roomId.slice("product-".length, "product-".length + 8)}…`,
    };
  }
  return { id: roomId, label: roomId, description: "Custom room" };
}

export const messageFormSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(1500, "Messages are limited to 1500 characters"),
});

export type MessageFormValues = z.infer<typeof messageFormSchema>;

/** Appends a message unless one with the same id is already present (socket + REST can overlap). */
export function mergeMessage(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  if (list.some((m) => m.id === message.id)) return list;
  return [...list, message];
}

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

export function formatMessageTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : timeFormatter.format(date);
}

const RECENT_ROOMS_KEY = "shopai_recent_rooms";

export function loadRecentRooms(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string" && ROOM_ID_PATTERN.test(id)).slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentRooms(ids: string[]) {
  try {
    window.localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(ids.slice(0, 8)));
  } catch {
    // Storage can be unavailable (private mode); recent rooms are a convenience only.
  }
}
