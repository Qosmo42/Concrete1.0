import type { Txn } from "./api";

export const gbp = (x: number, digits?: number) =>
  "£" + x.toLocaleString("en-GB", {
    minimumFractionDigits: digits ?? (x >= 1000 ? 0 : 2),
    maximumFractionDigits: digits ?? (x >= 1000 ? 0 : 2),
  });

export const pct = (x: number | null | undefined, digits = 1) =>
  x == null ? "—" : `${(x * 100).toFixed(digits)}%`;

export const num = (x: number) => x.toLocaleString("en-GB");

export const risk = (x: number) => (x < 0.01 ? x.toFixed(3) : x.toFixed(2));

export const simClock = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
  const t = d.toLocaleTimeString("en-GB", { hour12: false, timeZone: "UTC" });
  return { day, t };
};


const CAT: Record<string, string> = {
  digital_goods: "Digital goods", gift_cards: "Gift cards", crypto_exchange: "Crypto exchange",
};
const cap = (s: string) => CAT[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

export function describe(t: Txn): string {
  const f = t.flags;
  if (t.channel === "transfer") {
    const parts = ["Transfer"];
    if (f?.payee_new === 1) parts.push("new payee");
    if (f?.cop_result === "no_match") parts.push("name mismatch");
    if (f?.device_new) parts.push("new device");
    return parts.join(", ");
  }
  const parts = [cap(t.category), t.channel === "in_store" ? "in store" : "online"];
  if (f?.device_new) parts.push("new device");
  if (f?.ip_foreign) parts.push("foreign IP");
  return parts.join(", ");
}

export const FRAUD_LABEL: Record<string, string> = {
  card_testing: "Card testing",
  account_takeover: "Account takeover",
  app_scam: "APP scam",
  crypto_cashout: "Crypto cash-out",
  first_party: "First-party dispute",
};
