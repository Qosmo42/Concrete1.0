import { createClient } from "@supabase/supabase-js";
import {
  convertBetweenCurrencies,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
} from "../utils/currency";

type PaymentStatus = "pending" | "confirmed" | "failed";

type PaymentInvoice = {
  paymentId: string;
  paymentAttemptId: string;
  customerUid: string;
  customerEmail: string;
  offerId: string;
  offerName: string;
  offerType: string;
  billingCycle: "monthly" | "yearly" | "one_time";
  companyId: string;
  creatorId: string;
  grossAmount: number;
  currency: string;
  paymentProvider: string;
  operatorId?: string;
  countryCode?: string;
  phoneNumber?: string;
  referralCode?: string;
  referralProductId?: string;
  status: PaymentStatus;
  providerFee: number;
  platformFee: number;
  creatorNetAmount: number;
  checkoutUrl?: string;
  createdAt: string;
  expiresAt?: string;
  confirmedAt?: string;
  currentPeriodEnd?: string | null;
};

type SasPayTransaction = {
  id?: string;
  status?: string;
  checkout_url?: string;
  net_amount?: string | number;
  requested_amount?: string | number;
  amount?: string | number;
  currency?: string;
  message?: string;
};

type SasPayResponse = {
  success?: boolean;
  data?: SasPayTransaction;
  id?: string;
  status?: string;
  checkout_url?: string;
  net_amount?: string | number;
  requested_amount?: string | number;
  amount?: string | number;
  currency?: string;
  message?: string;
  error?: { message?: string; code?: string } | Record<string, unknown>;
  code?: number;
};

const MAX_INVOICE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type SignedPaymentReceipt = Pick<
  PaymentInvoice,
  | "paymentId"
  | "paymentAttemptId"
  | "customerUid"
  | "offerId"
  | "offerName"
  | "offerType"
  | "billingCycle"
  | "companyId"
  | "creatorId"
  | "grossAmount"
  | "currency"
  | "createdAt"
  | "expiresAt"
>;

const encodeBase64Url = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const decodeBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

async function getReceiptSigningKey(usage: KeyUsage[]): Promise<CryptoKey> {
  const secret = getSasPayApiKey();
  if (!secret) throw new Error("SASPAY_API_KEY n’est pas configurée côté serveur.");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usage,
  );
}

async function signPaymentReceipt(receipt: SignedPaymentReceipt): Promise<string> {
  const encodedPayload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(receipt)));
  const signingKey = await getReceiptSigningKey(["sign"]);
  const signature = await crypto.subtle.sign(
    "HMAC",
    signingKey,
    new TextEncoder().encode(encodedPayload),
  );
  return `${encodedPayload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function verifyPaymentReceipt(token: string): Promise<SignedPaymentReceipt | null> {
  const [encodedPayload, encodedSignature, ...extra] = token.split(".");
  if (!encodedPayload || !encodedSignature || extra.length > 0) return null;
  try {
    const signingKey = await getReceiptSigningKey(["verify"]);
    const isValid = await crypto.subtle.verify(
      "HMAC",
      signingKey,
      decodeBase64Url(encodedSignature),
      new TextEncoder().encode(encodedPayload),
    );
    if (!isValid) return null;
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedPayload))) as SignedPaymentReceipt;
  } catch {
    return null;
  }
}

function getSupabaseUserClient(accessToken: string) {
  const url =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_URL);
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY);
  if (!url || !key) throw new Error("Supabase serveur non configuré.");
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseAdminClient() {
  const url =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_URL);
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    (typeof import.meta !== "undefined" && import.meta.env?.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY n’est pas configurée côté serveur.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function requireAuthenticatedUser(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) {
    return { response: json({ success: false, error: "Authentification requise." }, 401) };
  }
  const token = authorization.slice("Bearer ".length).trim();
  if (!token) return { response: json({ success: false, error: "Authentification requise." }, 401) };

  try {
    const supabase = getSupabaseUserClient(token);
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user?.id) {
      return { response: json({ success: false, error: "Session Supabase invalide." }, 401) };
    }
    return { supabase, user: data.user };
  } catch (error) {
    console.error("Supabase authentication failed:", error);
    return { response: json({ success: false, error: "Authentification indisponible." }, 500) };
  }
}

function numericValue(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizedCurrency(value: unknown): string {
  return asString(value).toUpperCase();
}

const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

const asString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const asPositiveAmount = (value: unknown): number => {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
};

const badRequest = (message: string) => json({ success: false, error: message }, 400);

function getSasPayApiKey(): string {
  return (
    (typeof process !== "undefined" && process.env?.SASPAY_API_KEY) ||
    (typeof import.meta !== "undefined" && import.meta.env?.SASPAY_API_KEY) ||
    ""
  ).trim();
}

function getSasPayBaseUrl(apiKey: string): string {
  const isLiveKey = apiKey.startsWith("sk_live_");
  const isTestKey = apiKey.startsWith("sk_test_");
  if (import.meta.env.PROD && !isLiveKey) {
    throw new Error("La clé SASPay de production doit être configurée côté serveur.");
  }
  if (!import.meta.env.PROD && !isTestKey) {
    throw new Error("Utilisez une clé SASPay de test pour les essais.");
  }
  return isLiveKey ? "https://api.saspay.me/api/v1" : "https://sandbox-api.saspay.me/api/v1";
}

function sasPayErrorMessage(payload: SasPayResponse): string {
  if (payload.error && typeof payload.error.message === "string") return payload.error.message;
  if (payload.error && typeof payload.error === "object") {
    const details = Object.entries(payload.error)
      .flatMap(([field, messages]) =>
        Array.isArray(messages) ? messages.map((message) => `${field}: ${String(message)}`) : [],
      )
      .join(" ");
    if (details) return details;
  }
  if (payload.data?.message) return payload.data.message;
  return "SASPay a refusé la demande de paiement.";
}

function normalizeNetwork(operatorId: string, countryCode: string): string {
  const operator = operatorId.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_momo$/, "");
  return `${operator}_${countryCode.toLowerCase()}`;
}

function splitCustomerName(value: string): { first_name: string; last_name: string } {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  return {
    first_name: parts[0] || "Client",
    last_name: parts.slice(1).join(" ") || "Mansa",
  };
}

async function sasPayRequest(path: string, init: RequestInit): Promise<{ response: Response; payload: SasPayResponse }> {
  const key = getSasPayApiKey();
  if (!key) throw new Error("SASPAY_API_KEY n’est pas configurée côté serveur.");

  const response = await fetch(`${getSasPayBaseUrl(key)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const payload = (await response.json().catch(() => ({}))) as SasPayResponse;
  return { response, payload };
}

async function createPaymentInvoice(request: Request): Promise<Response> {
  const auth = await requireAuthenticatedUser(request);
  if (auth.response) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return badRequest("Corps de requête invalide.");

  const customerUid = auth.user.id;
  const customerEmail = auth.user.email || "";
  const offerId = asString(body.offerId);
  const offerNameFromClient = asString(body.offerName);
  const companyIdFromClient = asString(body.companyId);
  const creatorIdFromClient = asString(body.creatorId);
  const currency = asString(body.currency).toUpperCase();
  const countryCode = asString(body.countryCode).toUpperCase();
  const operatorId = asString(body.operatorId);
  const phoneNumber = asString(body.phoneNumber);
  const grossAmount = asPositiveAmount(body.grossAmount);
  const requestedCycle = asString(body.billingCycle).toLowerCase();
  const returnUrl = asString(body.returnUrl);
  const idempotencyKey = asString(body.idempotencyKey);

  if (!offerId) {
    return badRequest("L’offre sélectionnée est obligatoire.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return badRequest("La référence de cette tentative de paiement est invalide.");
  }
  if (!grossAmount || !currency || !countryCode || !operatorId || !phoneNumber) {
    return badRequest("Le montant, la devise, le pays, le réseau et le numéro sont obligatoires.");
  }
  if (!returnUrl) return badRequest("L’adresse de retour après le paiement est manquante.");
  try {
    const submittedOrigin = new URL(returnUrl).origin;
    const allowedOrigin = request.headers.get("origin") || new URL(request.url).origin;
    if (submittedOrigin !== allowedOrigin) return badRequest("L’adresse de retour est invalide.");
  } catch {
    return badRequest("L’adresse de retour est invalide.");
  }

  const { data: offer, error: offerError } = await auth.supabase
    .from("offers")
    .select("*")
    .eq("id", offerId)
    .maybeSingle();
  if (offerError || !offer) return json({ success: false, error: "Offre introuvable." }, 404);
  const offerStatus = asString((offer as any).status).toLowerCase();
  if (offerStatus !== "active") return badRequest("Cette offre n’est plus disponible.");

  const offerName = asString((offer as any).name) || offerNameFromClient;
  const companyId = asString((offer as any).company_id) || companyIdFromClient;
  const creatorId = asString((offer as any).creator_id) || creatorIdFromClient;
  if (!offerName || !companyId || !creatorId) return badRequest("Les informations de l’offre sont incomplètes.");

  const storedOfferCurrency = normalizedCurrency((offer as any).currency);
  const storedOfferPrice = asPositiveAmount((offer as any).price_amount);
  const storedBillingCycle = asString((offer as any).billing_cycle).toLowerCase() || "monthly";
  if (!storedOfferCurrency || !storedOfferPrice) return badRequest("Le prix de cette offre est invalide.");
  const billingCycle = (requestedCycle || storedBillingCycle) as "monthly" | "yearly" | "one_time";
  if (!(["monthly", "yearly", "one_time"] as string[]).includes(billingCycle)) {
    return badRequest("La formule choisie n’est pas valide.");
  }
  if (
    (storedBillingCycle === "one_time" && billingCycle !== "one_time") ||
    (storedBillingCycle === "yearly" && billingCycle !== "yearly") ||
    (storedBillingCycle === "monthly" && billingCycle === "one_time")
  ) {
    return badRequest("La formule choisie ne correspond pas à cette offre.");
  }
  const paymentCurrency = SUPPORTED_CURRENCIES[currency as CurrencyCode];
  if (!paymentCurrency || !SUPPORTED_CURRENCIES[storedOfferCurrency as CurrencyCode]) {
    return badRequest("La devise choisie n’est pas prise en charge.");
  }
  // Le checkout propose le prix de base et, selon l’offre, un tarif annuel réduit.
  // Ces deux montants sont recalculés ici à partir du prix enregistré, jamais du navigateur.
  const selectedBasePrice = billingCycle === "yearly" && storedBillingCycle === "monthly"
    ? storedOfferPrice * 12 * 0.8
    : storedOfferPrice;
  const expectedAmounts = [selectedBasePrice].map((price) => {
    const converted = convertBetweenCurrencies(
      price,
      storedOfferCurrency as CurrencyCode,
      currency as CurrencyCode,
    );
    return paymentCurrency.decimals === 0
      ? Math.round(converted)
      : Number(converted.toFixed(paymentCurrency.decimals));
  });
  if (!expectedAmounts.some((expected) => Math.abs(grossAmount - expected) <= 0.01)) {
    return badRequest("Le montant ne correspond pas au prix enregistré de cette offre.");
  }

  const { first_name, last_name } = splitCustomerName(asString(body.customerName) || customerEmail.split("@")[0]);
  const network = normalizeNetwork(operatorId, countryCode);

  let paymentAttemptId = "";
  try {
    const admin = getSupabaseAdminClient();
    const paymentFields = "id,user_id,offer_id,amount,currency,billing_cycle,status";
    const findAttempt = () => admin
      .from("payments")
      .select(paymentFields)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    const existingAttempt = await findAttempt();
    if (existingAttempt.error) throw existingAttempt.error;

    let paymentAttempt = existingAttempt.data;
    if (!paymentAttempt) {
      const insertedAttempt = await admin.from("payments")
        .insert({
        idempotency_key: idempotencyKey,
        user_id: customerUid,
        offer_id: offerId,
        amount: grossAmount,
        currency,
        billing_cycle: billingCycle,
        status: "pending",
        })
        .select(paymentFields)
        .single();
      if (insertedAttempt.error?.code === "23505") {
        const racedAttempt = await findAttempt();
        if (racedAttempt.error || !racedAttempt.data) throw racedAttempt.error || insertedAttempt.error;
        paymentAttempt = racedAttempt.data;
      } else if (insertedAttempt.error || !insertedAttempt.data) {
        throw insertedAttempt.error || new Error("Payment attempt was not saved.");
      } else {
        paymentAttempt = insertedAttempt.data;
      }
    }

    const sameRequest = paymentAttempt.user_id === customerUid
      && paymentAttempt.offer_id === offerId
      && Math.abs(Number(paymentAttempt.amount) - grossAmount) <= 0.01
      && String(paymentAttempt.currency).toUpperCase() === currency
      && paymentAttempt.billing_cycle === billingCycle;
    if (!sameRequest) {
      return json({ success: false, error: "Cette référence de paiement a déjà été utilisée." }, 409);
    }
    if (paymentAttempt.status !== "pending") {
      return json({ success: false, error: "Cette tentative de paiement est déjà terminée. Actualisez la page avant de réessayer." }, 409);
    }
    if (!paymentAttempt.id) throw new Error("Payment attempt was not saved.");
    paymentAttemptId = String(paymentAttempt.id);
  } catch (error) {
    console.error("Could not record pending payment attempt:", error);
    return json({ success: false, error: "La tentative de paiement n’a pas pu être enregistrée." }, 500);
  }

  let sasPayResult: { response: Response; payload: SasPayResponse };
  try {
    sasPayResult = await sasPayRequest("/payments/softpay/", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({
        amount: grossAmount.toFixed(2),
        currency,
        country: countryCode,
        network,
        description: offerName,
        return_url: returnUrl,
        metadata: { mansa_customer_uid: customerUid, mansa_offer_id: offerId },
        customer: {
          email: customerEmail,
          first_name,
          last_name,
          phone: phoneNumber,
        },
      }),
    });
  } catch (error) {
    console.error("SASPay payment request failed:", error);
    try {
      await getSupabaseAdminClient().from("payments")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", paymentAttemptId).eq("status", "pending");
    } catch { /* The durable pending attempt remains visible for later review. */ }
    return json({ success: false, error: "SASPay est momentanément indisponible." }, 502);
  }

  const sasPayData = sasPayResult.payload.data || sasPayResult.payload;
  if (
    !sasPayResult.response.ok ||
    sasPayResult.payload.success === false ||
    !sasPayData.id
  ) {
    console.error("SASPay rejected payment:", sasPayResult.payload);
    await getSupabaseAdminClient().from("payments")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("id", paymentAttemptId).eq("status", "pending");
    return json({ success: false, error: sasPayErrorMessage(sasPayResult.payload) }, sasPayResult.response.status || 502);
  }

  const { error: providerIdError } = await getSupabaseAdminClient().from("payments")
    .update({ sas_pay_transaction_id: sasPayData.id, updated_at: new Date().toISOString() })
    .eq("id", paymentAttemptId).eq("status", "pending");
  if (providerIdError) {
    console.error("SASPay payment ID could not be saved:", providerIdError);
    return json({ success: false, error: "Le paiement a été créé, mais son suivi n’a pas pu être enregistré." }, 500);
  }

  const now = new Date().toISOString();
  const expiry = new Date(Date.now() + MAX_INVOICE_AGE_MS).toISOString();
  const invoice: PaymentInvoice = {
    paymentId: sasPayData.id,
    paymentAttemptId,
    customerUid,
    customerEmail,
    offerId,
    offerName,
    offerType: asString(body.offerType) || "membership",
    billingCycle,
    companyId,
    creatorId,
    grossAmount,
    currency,
    paymentProvider: "saspay",
    operatorId,
    countryCode,
    phoneNumber,
    referralCode: asString(body.referralCode) || undefined,
    referralProductId: asString(body.referralProductId) || undefined,
    status: sasPayData.status?.toUpperCase() === "SUCCESS" ? "confirmed" : "pending",
    providerFee: 0,
    platformFee: 0,
    creatorNetAmount: Number(sasPayData.net_amount) || grossAmount,
    checkoutUrl: sasPayData.checkout_url || undefined,
    createdAt: now,
    expiresAt: expiry,
    ...(sasPayData.status?.toUpperCase() === "SUCCESS" ? { confirmedAt: now } : {}),
  };
  const confirmationToken = await signPaymentReceipt({
    paymentId: invoice.paymentId,
    paymentAttemptId: invoice.paymentAttemptId,
    customerUid: invoice.customerUid,
    offerId: invoice.offerId,
    offerName: invoice.offerName,
    offerType: invoice.offerType,
    billingCycle: invoice.billingCycle,
    companyId: invoice.companyId,
    creatorId: invoice.creatorId,
    grossAmount: invoice.grossAmount,
    currency: invoice.currency,
    createdAt: invoice.createdAt,
    expiresAt: invoice.expiresAt,
  });

  return json({ success: true, invoice, confirmationToken });
}

async function confirmPaymentInvoice(request: Request, paymentId: string): Promise<Response> {
  const auth = await requireAuthenticatedUser(request);
  if (auth.response) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const receipt = await verifyPaymentReceipt(asString(body?.confirmationToken));
  if (!receipt || receipt.paymentId !== paymentId) {
    return json({ success: false, error: "La confirmation du paiement n’est pas valide." }, 403);
  }
  if (receipt.customerUid !== auth.user.id) {
    return json({ success: false, error: "Cette facture n’appartient pas à votre compte." }, 403);
  }
  const expiresAt = Date.parse(receipt.expiresAt || "");
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return json({ success: false, error: "La facture SASPay a expiré." }, 410);
  }

  let sasPayResult: { response: Response; payload: SasPayResponse };
  try {
    sasPayResult = await sasPayRequest(`/payments/${encodeURIComponent(paymentId)}/verify/`, { method: "GET" });
  } catch (error) {
    console.error("SASPay verification failed:", error);
    return json({ success: false, error: "SASPay est momentanément indisponible." }, 502);
  }

  const paymentData = sasPayResult.payload.data || sasPayResult.payload;
  const status = paymentData.status?.toUpperCase();
  if (!sasPayResult.response.ok) {
    return json({ success: false, error: sasPayErrorMessage(sasPayResult.payload) }, sasPayResult.response.status || 502);
  }

  if (status === "SUCCESS") {
    if (paymentData.id && paymentData.id !== paymentId) {
      return json({ success: false, error: "L’identifiant confirmé par SASPay ne correspond pas à la facture." }, 409);
    }
    const providerAmount = numericValue(paymentData.requested_amount, paymentData.amount);
    const providerCurrency = normalizedCurrency(paymentData.currency);
    if (providerAmount === null || Math.abs(providerAmount - receipt.grossAmount) > 0.01) {
      return json({ success: false, error: "Le montant confirmé par SASPay ne correspond pas à la facture." }, 409);
    }
    if (!providerCurrency || providerCurrency !== receipt.currency) {
      return json({ success: false, error: "La devise confirmée par SASPay ne correspond pas à la facture." }, 409);
    }

    let currentPeriodEnd: string | null = null;
    let paymentApplied = true;
    try {
      const admin = getSupabaseAdminClient();
      const { data: activation, error } = await admin.rpc("confirm_saspay_membership_payment", {
        p_sas_pay_transaction_id: paymentId,
        p_provider_amount: providerAmount,
        p_provider_currency: providerCurrency,
      });
      if (error) throw error;
      currentPeriodEnd = activation?.current_period_end ? String(activation.current_period_end) : null;
      paymentApplied = activation?.applied !== false;

      const { error: membershipError } = await auth.supabase.rpc("join_community", {
        p_community_id: receipt.companyId,
      });
      if (membershipError) throw membershipError;
    } catch (error) {
      console.error("Paid offer access activation failed:", error);
      return json({ success: false, error: "Le paiement est confirmé, mais l’accès n’a pas pu être activé." }, 500);
    }
    const invoice: PaymentInvoice = {
      ...receipt,
      customerEmail: auth.user.email || "",
      paymentProvider: "saspay",
      status: "confirmed",
      providerFee: 0,
      platformFee: 0,
      creatorNetAmount: Number(paymentData.net_amount) || receipt.grossAmount,
      confirmedAt: new Date().toISOString(),
      currentPeriodEnd,
    };
    return json({ success: true, paymentApplied, invoice });
  }

  if (status === "FAILED" || status === "CANCELLED") {
    await getSupabaseAdminClient().from("payments")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("sas_pay_transaction_id", paymentId).eq("status", "pending");
    return json({ success: false, error: "Le paiement SASPay a échoué." }, 402);
  }

  return json({ success: false, pending: true, error: "Le paiement SASPay est encore en attente." }, 202);
}

async function claimFreeOffer(request: Request): Promise<Response> {
  const auth = await requireAuthenticatedUser(request);
  if (auth.response) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const offerId = asString(body?.offerId);
  if (!offerId) return badRequest("L’offre est obligatoire.");

  const { data: offer, error: offerError } = await auth.supabase
    .from("offers")
    .select("id, company_id, status, pricing_type, price_amount")
    .eq("id", offerId)
    .maybeSingle();
  if (offerError || !offer) return json({ success: false, error: "Offre introuvable." }, 404);
  if (asString((offer as any).status).toLowerCase() !== "active") return badRequest("Cette offre n’est plus disponible.");
  const price = Number((offer as any).price_amount);
  const pricingType = asString((offer as any).pricing_type).toLowerCase();
  if (price !== 0 || (pricingType && pricingType !== "free")) {
    return badRequest("Cette offre n’est pas gratuite.");
  }

  try {
    const admin = getSupabaseAdminClient();
    const { error } = await admin.from("member_entitlements").upsert(
      {
        member_id: auth.user.id,
        offer_id: offer.id,
        status: "free",
        granted_at: new Date().toISOString(),
        provider: "free",
        metadata: { company_id: offer.company_id },
      },
      { onConflict: "member_id,offer_id" },
    );
    if (error) throw error;
    const { error: membershipError } = await auth.supabase.rpc("join_community", {
      p_community_id: offer.company_id,
    });
    if (membershipError) throw membershipError;
    return json({ success: true, offerId: offer.id });
  } catch (error) {
    console.error("Free entitlement creation failed:", error);
    return json({ success: false, error: "L’offre gratuite n’a pas pu être activée." }, 500);
  }
}

export async function handlePaymentRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const createPath = "/api/payment/invoices";
  const confirmMatch = url.pathname.match(/^\/api\/payment\/invoices\/([^/]+)\/confirm$/);
  const freeOfferPath = "/api/payment/entitlements/free";

  if (url.pathname === freeOfferPath) {
    if (request.method !== "POST") return json({ success: false, error: "Méthode non prise en charge." }, 405);
    return claimFreeOffer(request);
  }

  if (url.pathname === createPath) {
    if (request.method !== "POST") return json({ success: false, error: "Méthode non prise en charge." }, 405);
    return createPaymentInvoice(request);
  }

  if (confirmMatch) {
    if (request.method !== "POST") return json({ success: false, error: "Méthode non prise en charge." }, 405);
    return confirmPaymentInvoice(request, decodeURIComponent(confirmMatch[1]));
  }

  return null;
}
