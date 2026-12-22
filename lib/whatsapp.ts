import { site } from "@/data/site";
import type { CartItem } from "@/lib/store";

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

export const hasWhatsApp = () => /^\d{10,15}$/.test(site.whatsapp);

export function buildOrderMessage(items: CartItem[]) {
  const lines = items.map(
    (i) =>
      `• ${i.name} (${i.color}, ${i.size}) × ${i.qty} — ${inr(
        i.price * i.qty
      )}`
  );
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  return [
    `Hello ${site.name}! I would like to order:`,
    "",
    ...lines,
    "",
    `Total: ${inr(total)}`,
    "",
    "My name:",
    "Delivery address:",
    "Pincode:",
  ].join("\n");
}

export function whatsappHref(items: CartItem[]) {
  const text = encodeURIComponent(buildOrderMessage(items));
  return `https://wa.me/${site.whatsapp}?text=${text}`;
}
