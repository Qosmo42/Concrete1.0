import { createClient } from "@supabase/supabase-js";

class DiscordServiceError extends Error {
  constructor(message: string, readonly statusCode = 500) {
    super(message);
    this.name = "DiscordServiceError";
  }
}

type DiscordApiError = { message?: string; code?: number };

async function discordCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new DiscordServiceError("Le bot Discord n’est pas configuré côté serveur.", 503);

  let response: Response;
  try {
    response = await fetch(`https://discord.com/api/v10${path}`, {
      ...init,
      headers: {
        Authorization: `Bot ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new DiscordServiceError("Impossible de joindre Discord. Réessayez.", 502);
  }

  const payload = (await response.json().catch(() => null)) as T | DiscordApiError | null;
  if (!response.ok) {
    if (response.status === 401) throw new DiscordServiceError("Le token du bot Discord est invalide.", 503);
    if (response.status === 404) throw new DiscordServiceError("Le bot ne trouve plus ce serveur Discord.", 404);
    if (response.status === 403) throw new DiscordServiceError("Le bot n’a pas les permissions Discord nécessaires.", 503);
    throw new DiscordServiceError("Discord a refusé la requête. Vérifiez les permissions du bot.", 502);
  }
  return payload as T;
}

function authenticatedClient(accessToken: string) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase n’est pas configuré pour le bot Discord.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

async function authorizeGuild(accessToken: string, companyId: string, guildId: string): Promise<void> {
  const client = authenticatedClient(accessToken);
  const { data: { user }, error: authError } = await client.auth.getUser(accessToken);
  if (authError || !user) throw new DiscordServiceError("Votre session a expiré. Reconnectez-vous.", 401);

  const { data: entitlements, error: entitlementError } = await client
    .from("member_entitlements")
    .select("*")
    .eq("member_id", user.id);
  if (entitlementError) throw new DiscordServiceError("Impossible de vérifier vos droits d’accès.", 503);

  const activeOfferIds = (entitlements || []).filter((row) => {
    const expiryValue = row.current_period_end || row.expires_at || row.expiresAt || row.valid_until || row.ends_at || row.trial_ends_at;
    const expiry = expiryValue ? Date.parse(String(expiryValue)) : Number.POSITIVE_INFINITY;
    const status = String(row.status || "").toLowerCase();
    const graceMs = status === "paid" && row.current_period_end ? 2 * 24 * 60 * 60 * 1000 : 0;
    return ["free", "paid", "trial"].includes(status) && expiry + graceMs > Date.now();
  }).map((row) => String(row.offer_id || "")).filter(Boolean);
  if (!activeOfferIds.length) throw new DiscordServiceError("Aucun droit actif ne donne accès à ce serveur.", 403);

  const { data: linkedRows, error: linkedError } = await client
    .from("offer_discord_channels")
    .select("offer_id,server_id")
    .eq("server_id", guildId)
    .in("offer_id", activeOfferIds);
  if (linkedError) throw new DiscordServiceError("Impossible de vérifier le serveur lié à l’offre.", 503);
  const offerIds = [...new Set((linkedRows || []).map((row) => String(row.offer_id || "")))];
  if (!offerIds.length) throw new DiscordServiceError("Aucun droit actif ne donne accès à ce serveur.", 403);

  const { data: companyOffers, error: companyError } = await client
    .from("offers")
    .select("id")
    .eq("company_id", companyId)
    .in("id", offerIds);
  if (companyError) throw new DiscordServiceError("Impossible de vérifier l’entreprise de ce serveur.", 503);
  if (!companyOffers?.length) throw new DiscordServiceError("Aucun droit actif ne donne accès à ce serveur.", 403);
}

async function createGuildInvite(guildId: string): Promise<string> {
  if (!/^\d{17,20}$/.test(guildId)) throw new DiscordServiceError("L’identifiant du serveur Discord est invalide.", 400);
  const channels = await discordCall<Array<{ id: string; type: number }>>(`/guilds/${guildId}/channels`);
  const candidates = channels.filter((channel) => [0, 2, 5, 13].includes(channel.type));
  for (const channel of candidates) {
    try {
      const invite = await discordCall<{ code: string }>(`/channels/${channel.id}/invites`, {
        method: "POST",
        body: JSON.stringify({ max_age: 86400, max_uses: 1, unique: true, temporary: false }),
      });
      return `https://discord.gg/${invite.code}`;
    } catch (error) {
      if (!(error instanceof DiscordServiceError) || error.statusCode !== 503) throw error;
    }
  }
  throw new DiscordServiceError("Le bot ne peut créer d’invitation dans aucun salon du serveur.", 503);
}

export async function handleDiscordRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/discord/request-server-invite") return null;
  if (request.method !== "POST") {
    return Response.json({ authorized: false, error: "Méthode non prise en charge." }, { status: 405 });
  }

  try {
    const accessToken = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (!accessToken) throw new DiscordServiceError("Votre session a expiré. Reconnectez-vous.", 401);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const companyId = typeof body.companyId === "string" ? body.companyId.trim() : "";
    const rawGuildId = typeof body.channelId === "string" ? body.channelId.trim() : "";
    const guildId = rawGuildId.replace(/^dc-/i, "");
    await authorizeGuild(accessToken, companyId, guildId);
    const inviteLink = await createGuildInvite(guildId);
    return Response.json({ authorized: true, inviteLink }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = error instanceof DiscordServiceError ? error.statusCode : 500;
    const message = error instanceof DiscordServiceError ? error.message : "Une erreur serveur est survenue. Réessayez.";
    return Response.json({ authorized: false, error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}
