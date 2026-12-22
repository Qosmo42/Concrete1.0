"use client";

import { useSyncExternalStore } from "react";
import { createGuestSession, getDefaultForumState } from "@/lib/membership";
import {
  STORAGE_EVENT_NAME,
  readAuthSession,
  readForumState,
} from "@/lib/membership-storage";
import type { AuthSession, ForumState } from "@/lib/membership-types";

const serverGuest = createGuestSession();
const serverForum = getDefaultForumState();

let cachedAuthRaw: string | null = null;
let cachedAuthValue: AuthSession = serverGuest;

let cachedForumRaw: string | null = null;
let cachedForumValue: ForumState = serverForum;

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (): void => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(STORAGE_EVENT_NAME, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(STORAGE_EVENT_NAME, handler);
  };
}

function getAuthSnapshot(): AuthSession {
  if (typeof window === "undefined") return serverGuest;
  const raw = window.localStorage.getItem("lingkarkarya_auth_v1");
  if (raw !== cachedAuthRaw) {
    cachedAuthRaw = raw;
    cachedAuthValue = readAuthSession();
  }
  return cachedAuthValue;
}

function getForumSnapshot(): ForumState {
  if (typeof window === "undefined") return serverForum;
  const raw = window.localStorage.getItem("lingkarkarya_forum_v1");
  if (raw !== cachedForumRaw) {
    cachedForumRaw = raw;
    cachedForumValue = readForumState();
  }
  return cachedForumValue;
}

export function useAuthSession(): AuthSession {
  return useSyncExternalStore(subscribe, getAuthSnapshot, () => serverGuest);
}

export function useForumState(): ForumState {
  return useSyncExternalStore(subscribe, getForumSnapshot, () => serverForum);
}
