import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const CODE_TTL_MS = 15 * 60 * 1000;
const POLL_INTERVAL_MS = 1_000;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const pendingCodes = new Map<string, VerificationRecord>();
let updateOffset: number | undefined;
let lastPollAt = 0;
let polling: Promise<void> | null = null;

type VerificationRecord = {
  expiresAt: number;
  channelInfo?: TelegramChannelInfo;
  error?: string;
};

export type TelegramChannelInfo = {
  chatId: string;
  title: string;
  type: string;
  memberCount?: number;
};

export class TelegramServiceError extends Error {
  constructor(message: string, readonly statusCode = 500) {
    super(message);
    this.name = "TelegramServiceError";
  }
}

function requireBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new TelegramServiceError(
      "Le bot Telegram n’est pas encore configuré côté serveur.",
      503,
    );
  }
  return token;
}

async function telegramCall<T>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const token = requireBotToken();
  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new TelegramServiceError("Impossible de joindre Telegram. Réessayez.", 502);
  }

  const body = (await response.json().catch(() => null)) as
    | { ok?: boolean; result?: T; description?: string }
    | null;
  if (!response.ok || !body?.ok) {
    const message = body?.description?.toLowerCase() || "";
    if (response.status === 401) {
      throw new TelegramServiceError("Le jeton du bot Telegram est invalide.", 503);
    }
    if (response.status === 409) {
      throw new TelegramServiceError(
        "Un webhook est actif sur ce bot; le polling de vérification ne peut pas démarrer.",
        503,
      );
    }
    throw new TelegramServiceError(
      message.includes("chat not found")
        ? "Le bot ne trouve pas ce canal Telegram. Vérifiez l’identifiant et ses droits."
        : "Telegram a refusé la requête. Vérifiez les droits du bot puis réessayez.",
      502,
    );
  }
  return body.result as T;
}

function cleanupExpiredCodes() {
  const now = Date.now();
  for (const [code, record] of pendingCodes) {
    if (record.expiresAt <= now) pendingCodes.delete(code);
  }
}

function createCode(): string {
  let code = "";
  while (code.length < 6) {
    code += CODE_ALPHABET[randomBytes(1)[0] % CODE_ALPHABET.length];
  }
  return code;
}

export async function generateTelegramCode(): Promise<{ code: string; expiresInSeconds: number }> {
  requireBotToken();
  await telegramCall<{ id: number }>("getMe");
  cleanupExpiredCodes();
  if (pendingCodes.size >= 500) {
    throw new TelegramServiceError("Trop de demandes simultanées. Réessayez dans quelques minutes.", 429);
  }
  let code = createCode();
  while (pendingCodes.has(code)) code = createCode();
  pendingCodes.set(code, { expiresAt: Date.now() + CODE_TTL_MS });
  return { code, expiresInSeconds: CODE_TTL_MS / 1000 };
}

async function pollTelegramUpdates(): Promise<void> {
  const now = Date.now();
  if (polling) return polling;
  if (now - lastPollAt < POLL_INTERVAL_MS) return;
  lastPollAt = now;

  polling = (async () => {
    const updates = await telegramCall<Array<Record<string, any>>>("getUpdates", {
      ...(updateOffset === undefined ? {} : { offset: updateOffset }),
      timeout: 0,
      allowed_updates: ["channel_post", "message"],
    });

    for (const update of updates) {
      updateOffset = Math.max(updateOffset ?? 0, Number(update.update_id) + 1);
      const post = update.channel_post || update.message;
      const chat = post?.chat;
      if (!post || !chat || chat.type === "private") continue;

      const code = String(post.text || post.caption || "").trim().toUpperCase();
      const record = pendingCodes.get(code);
      if (!record || record.expiresAt <= Date.now() || record.channelInfo) continue;

      const me = await telegramCall<{ id: number }>("getMe");
      const member = await telegramCall<Record<string, any>>("getChatMember", {
        chat_id: chat.id,
        user_id: me.id,
      });
      const isAdmin = member.status === "administrator" || member.status === "creator";
      if (!isAdmin || member.can_invite_users === false) {
        record.error = "Le bot doit être administrateur et avoir le droit d’inviter des utilisateurs.";
        continue;
      }

      let memberCount: number | undefined;
      try {
        memberCount = await telegramCall<number>("getChatMemberCount", { chat_id: chat.id });
      } catch {
        // Le nombre de membres est facultatif; la liaison ne doit pas dépendre de cette statistique.
      }
      record.channelInfo = {
        chatId: String(chat.id),
        title: String(chat.title || chat.username || "Canal Telegram"),
        type: String(chat.type || "channel"),
        memberCount,
      };
      record.error = undefined;
    }
  })();

  try {
    await polling;
  } finally {
    polling = null;
  }
}

export async function checkTelegramCode(code: string) {
  cleanupExpiredCodes();
  const normalized = code.trim().toUpperCase();
  const record = pendingCodes.get(normalized);
  if (!record) return { status: "expired" as const };
  if (!record.channelInfo && !record.error) await pollTelegramUpdates();
  if (record.channelInfo) return { status: "verified" as const, channelInfo: record.channelInfo };
  if (record.error) return { status: "error" as const, message: record.error };
  return { status: "pending" as const };
}

export function consumeTelegramCode(code: string): boolean {
  return pendingCodes.delete(code.trim().toUpperCase());
}

function getAuthenticatedSupabase(accessToken: string) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase n’est pas configuré pour le bot Telegram.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export function normalizeTelegramChatId(value: string): string {
  return value.trim().replace(/^tg-/i, "");
}

export async function createMemberTelegramInvite(
  accessToken: string,
  input: { companyId: string; channelId: string },
): Promise<string> {
  const companyId = input.companyId.trim();
  const channelId = normalizeTelegramChatId(input.channelId);
  if (!/^-?\d+$/.test(channelId) || !companyId) {
    throw new TelegramServiceError("Les informations du canal sont invalides.", 400);
  }

  const client = getAuthenticatedSupabase(accessToken);
  const { data: userData, error: authError } = await client.auth.getUser(accessToken);
  if (authError || !userData.user) {
    throw new TelegramServiceError("Votre session a expiré. Reconnectez-vous.", 401);
  }

  const { data: entitlements, error: entitlementError } = await client
    .from("member_entitlements")
    .select("*")
    .eq("member_id", userData.user.id);
  if (entitlementError) {
    throw new TelegramServiceError("Impossible de vérifier vos droits d’accès.", 503);
  }

  const now = Date.now();
  const activeOfferIds = (entitlements || [])
    .filter((item) => {
      const status = String(item.status || "").toLowerCase();
      const expiryValue =
        item.current_period_end || item.expires_at || item.expiresAt || item.valid_until || item.ends_at || item.trial_ends_at;
      const expiry = expiryValue ? Date.parse(String(expiryValue)) : Number.POSITIVE_INFINITY;
      const graceMs = status === "paid" && item.current_period_end ? 2 * 24 * 60 * 60 * 1000 : 0;
      return ["free", "paid", "trial"].includes(status) && expiry + graceMs > now;
    })
    .map((item) => String(item.offer_id || ""))
    .filter(Boolean);
  if (!activeOfferIds.length) {
    throw new TelegramServiceError("Aucun droit actif ne donne accès à ce canal.", 403);
  }

  const { data: channels, error: channelError } = await client
    .from("offer_telegram_channels")
    .select("offer_id,channel_id")
    .eq("channel_id", channelId)
    .in("offer_id", activeOfferIds);
  if (channelError) {
    throw new TelegramServiceError("Impossible de vérifier l’accès à ce canal.", 503);
  }
  const linkedOfferIds = [...new Set((channels || []).map((row) => String(row.offer_id || "")))];
  if (!linkedOfferIds.length) {
    throw new TelegramServiceError("Aucun droit actif ne donne accès à ce canal.", 403);
  }

  const { data: companyOffers, error: offersError } = await client
    .from("offers")
    .select("id")
    .eq("company_id", companyId)
    .in("id", linkedOfferIds);
  if (offersError) {
    throw new TelegramServiceError("Impossible de vérifier l’entreprise de ce canal.", 503);
  }
  if (!companyOffers?.length) {
    throw new TelegramServiceError("Aucun droit actif ne donne accès à ce canal.", 403);
  }

  const bot = await telegramCall<{ id: number }>("getMe");
  const member = await telegramCall<Record<string, any>>("getChatMember", {
    chat_id: channelId,
    user_id: bot.id,
  });
  if (
    (member.status !== "administrator" && member.status !== "creator") ||
    member.can_invite_users === false
  ) {
    throw new TelegramServiceError("Le bot n’a plus le droit de créer des invitations pour ce canal.", 503);
  }

  const invite = await telegramCall<{ invite_link: string }>("createChatInviteLink", {
    chat_id: channelId,
    member_limit: 1,
    expire_date: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
    name: `Mansa member ${userData.user.id.slice(0, 8)}`,
  });
  return invite.invite_link;
}

export function toTelegramErrorResponse(error: unknown): Response {
  const status = error instanceof TelegramServiceError ? error.statusCode : 500;
  const message =
    error instanceof TelegramServiceError
      ? error.message
      : "Une erreur serveur est survenue. Réessayez.";
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleTelegramRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/telegram/")) return null;

  try {
    if (url.pathname === "/api/telegram/generate-code" && request.method === "GET") {
      return Response.json(await generateTelegramCode(), {
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/api/telegram/check-verification" && request.method === "GET") {
      const code = url.searchParams.get("code") || "";
      if (!/^[23456789A-HJ-NP-Z]{6}$/i.test(code)) {
        return Response.json({ status: "expired" }, { headers: { "Cache-Control": "no-store" } });
      }
      return Response.json(await checkTelegramCode(code), {
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/api/telegram/consume-code" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as { code?: unknown };
      const consumed = consumeTelegramCode(typeof body.code === "string" ? body.code : "");
      return Response.json(
        { consumed },
        { status: consumed ? 200 : 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (url.pathname === "/api/telegram/request-channel-invite" && request.method === "POST") {
      const accessToken = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
      if (!accessToken) throw new TelegramServiceError("Votre session a expiré. Reconnectez-vous.", 401);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const inviteLink = await createMemberTelegramInvite(accessToken, {
        companyId: typeof body.companyId === "string" ? body.companyId : "",
        channelId: typeof body.channelId === "string" ? body.channelId : "",
      });
      return Response.json(
        { authorized: true, inviteLink },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    return Response.json({ error: "Méthode ou route Telegram non prise en charge." }, { status: 405 });
  } catch (error) {
    const response = toTelegramErrorResponse(error);
    if (url.pathname === "/api/telegram/request-channel-invite") {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      return Response.json(
        { authorized: false, error: payload.error || "Accès refusé." },
        { status: response.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    return response;
  }
}
