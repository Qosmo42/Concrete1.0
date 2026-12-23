import { supabase } from "./supabase";

export interface SubscriptionPaymentHistoryItem {
  id: string;
  amount: number;
  currency: string;
  status: "pending" | "success" | "failed" | string;
  createdAt: string;
  confirmedAt?: string | null;
}

export interface SubscriptionReminderNotification {
  id: string;
  offerId: string;
  title: string;
  message: string;
  reminderDays: number;
  periodEnd: string;
  createdAt: string;
  readAt?: string | null;
}

export async function fetchSubscriptionPaymentHistory(
  userId: string,
  offerId: string,
): Promise<SubscriptionPaymentHistoryItem[]> {
  if (!userId || !offerId) return [];
  const { data, error } = await supabase
    .from("payments")
    .select("id, amount, currency, status, created_at, confirmed_at")
    .eq("user_id", userId)
    .eq("offer_id", offerId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("Impossible de charger l’historique des paiements.");
  return (data || []).map((row) => ({
    id: row.id,
    amount: Number(row.amount),
    currency: String(row.currency || ""),
    status: String(row.status || "pending"),
    createdAt: String(row.created_at),
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
  }));
}

export async function fetchSubscriptionReminders(
  userId: string,
): Promise<SubscriptionReminderNotification[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from("subscription_notifications")
    .select("id, offer_id, title, message, reminder_days, period_end, created_at, read_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error("Impossible de charger les notifications.");
  return (data || []).map((row) => ({
    id: row.id,
    offerId: String(row.offer_id),
    title: String(row.title),
    message: String(row.message),
    reminderDays: Number(row.reminder_days),
    periodEnd: String(row.period_end),
    createdAt: String(row.created_at),
    readAt: row.read_at ? String(row.read_at) : null,
  }));
}

export async function markSubscriptionReminderRead(id: string): Promise<void> {
  if (!id) return;
  const { error } = await supabase
    .from("subscription_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null);
  if (error) throw new Error("Impossible de mettre à jour cette notification.");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mansa_subscription_notifications_updated"));
  }
}
