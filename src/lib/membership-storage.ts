import {
  computeValidUntilDate,
  createDemoSession,
  createGuestSession,
  getDefaultForumState,
  toggleUpvoteItem,
} from "./membership";
import type {
  AuthSession,
  ForumReply,
  ForumState,
  ForumThread,
  MembershipTier,
} from "./membership-types";

export const AUTH_STORAGE_KEY = "lingkarkarya_auth_v1";
export const FORUM_STORAGE_KEY = "lingkarkarya_forum_v1";
export const STORAGE_EVENT_NAME = "lingkarkarya-storage-change";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function emitChange(): void {
  if (!isBrowser()) return;
  window.dispatchEvent(new Event(STORAGE_EVENT_NAME));
}

export function readAuthSession(): AuthSession {
  if (!isBrowser()) return createGuestSession();
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return createGuestSession();
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      parsed.tier === "guest" ||
      parsed.tier === "free" ||
      parsed.tier === "pro_monthly" ||
      parsed.tier === "pro_yearly"
    ) {
      return {
        ...createGuestSession(),
        ...parsed,
        savedContentIds: Array.isArray(parsed.savedContentIds)
          ? parsed.savedContentIds
          : [],
      };
    }
    return createGuestSession();
  } catch {
    return createGuestSession();
  }
}

export function writeAuthSession(session: AuthSession): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  emitChange();
}

export function switchDemoAccount(tier: MembershipTier): AuthSession {
  const prev = readAuthSession();
  const next = createDemoSession(tier);
  const merged: AuthSession = {
    ...next,
    savedContentIds: tier === "guest" ? [] : prev.savedContentIds,
  };
  writeAuthSession(merged);
  return merged;
}

export function upgradeSessionTier(
  tier: Exclude<MembershipTier, "guest">
): AuthSession {
  const prev = readAuthSession();
  if (prev.tier === "guest") {
    const next = createDemoSession(tier);
    next.validUntil = computeValidUntilDate(tier);
    writeAuthSession(next);
    return next;
  }
  const updated: AuthSession = {
    ...prev,
    tier,
    validUntil: computeValidUntilDate(tier),
  };
  writeAuthSession(updated);
  return updated;
}

export function loginCustomMember(payload: {
  name: string;
  email: string;
  role: string;
  city: string;
  tier?: Exclude<MembershipTier, "guest">;
}): AuthSession {
  const tier = payload.tier ?? "free";
  const session: AuthSession = {
    tier,
    memberId: `mem-custom-${Date.now()}`,
    name: payload.name.trim(),
    email: payload.email.trim(),
    role: payload.role.trim() || "Anggota Komunitas",
    city: payload.city.trim() || "Indonesia",
    bio: "Anggota baru LingkarKarya Club yang aktif berdiskusi dan bertukar pengalaman praktis.",
    avatar: "/images/avatar-nadia.webp",
    validUntil: computeValidUntilDate(tier),
    savedContentIds: [],
  };
  writeAuthSession(session);
  return session;
}

export function updateMemberProfile(patch: {
  name: string;
  role: string;
  city: string;
  bio: string;
}): AuthSession {
  const prev = readAuthSession();
  const next: AuthSession = {
    ...prev,
    name: patch.name.trim() || prev.name,
    role: patch.role.trim() || prev.role,
    city: patch.city.trim() || prev.city,
    bio: patch.bio.trim() || prev.bio,
  };
  writeAuthSession(next);
  return next;
}

export function toggleSavedContent(contentId: string): AuthSession {
  const prev = readAuthSession();
  const exists = prev.savedContentIds.includes(contentId);
  const next: AuthSession = {
    ...prev,
    savedContentIds: exists
      ? prev.savedContentIds.filter((id) => id !== contentId)
      : [...prev.savedContentIds, contentId],
  };
  writeAuthSession(next);
  return next;
}

export function readForumState(): ForumState {
  if (!isBrowser()) return getDefaultForumState();
  try {
    const raw = window.localStorage.getItem(FORUM_STORAGE_KEY);
    if (!raw) return getDefaultForumState();
    const parsed = JSON.parse(raw) as Partial<ForumState>;
    if (!Array.isArray(parsed.threads) || !Array.isArray(parsed.replies)) {
      return getDefaultForumState();
    }
    return {
      threads: parsed.threads,
      replies: parsed.replies,
      upvotedThreadIds: Array.isArray(parsed.upvotedThreadIds)
        ? parsed.upvotedThreadIds
        : [],
      upvotedReplyIds: Array.isArray(parsed.upvotedReplyIds)
        ? parsed.upvotedReplyIds
        : [],
    };
  } catch {
    return getDefaultForumState();
  }
}

export function writeForumState(state: ForumState): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(FORUM_STORAGE_KEY, JSON.stringify(state));
  emitChange();
}

export function createForumThread(
  input: {
    channelId: string;
    title: string;
    body: string;
    tags: string[];
  },
  session: AuthSession
): ForumThread {
  const state = readForumState();
  const newThread: ForumThread = {
    id: `thr-${Date.now()}`,
    channelId: input.channelId,
    title: input.title.trim(),
    body: input.body.trim(),
    authorId: session.memberId ?? "guest",
    authorName: session.name,
    authorAvatar: session.avatar,
    authorTier: session.tier,
    authorIsMentor: session.isMentor,
    createdAt: new Date().toISOString(),
    upvotes: 1,
    tags: input.tags.filter(Boolean).slice(0, 4),
  };
  writeForumState({
    ...state,
    threads: [newThread, ...state.threads],
    upvotedThreadIds: [...state.upvotedThreadIds, newThread.id],
  });
  return newThread;
}

export function createForumReply(
  input: {
    threadId: string;
    parentId: string | null;
    body: string;
  },
  session: AuthSession
): ForumReply {
  const state = readForumState();
  const newReply: ForumReply = {
    id: `rep-${Date.now()}`,
    threadId: input.threadId,
    parentId: input.parentId,
    authorId: session.memberId ?? "guest",
    authorName: session.name,
    authorAvatar: session.avatar,
    authorTier: session.tier,
    authorIsMentor: session.isMentor,
    body: input.body.trim(),
    createdAt: new Date().toISOString(),
    upvotes: 1,
  };
  writeForumState({
    ...state,
    replies: [...state.replies, newReply],
    upvotedReplyIds: [...state.upvotedReplyIds, newReply.id],
  });
  return newReply;
}

export function toggleThreadUpvote(threadId: string): ForumState {
  const state = readForumState();
  const result = toggleUpvoteItem(
    state.threads,
    state.upvotedThreadIds,
    threadId
  );
  const next: ForumState = {
    ...state,
    threads: result.items,
    upvotedThreadIds: result.upvotedIds,
  };
  writeForumState(next);
  return next;
}

export function toggleReplyUpvote(replyId: string): ForumState {
  const state = readForumState();
  const result = toggleUpvoteItem(
    state.replies,
    state.upvotedReplyIds,
    replyId
  );
  const next: ForumState = {
    ...state,
    replies: result.items,
    upvotedReplyIds: result.upvotedIds,
  };
  writeForumState(next);
  return next;
}

export function resetForumDemoData(): ForumState {
  const fresh = getDefaultForumState();
  writeForumState(fresh);
  return fresh;
}
