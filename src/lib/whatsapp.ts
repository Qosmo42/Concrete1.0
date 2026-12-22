import { Product, SITE_CONFIG, formatPrice } from "@/data/site";

export function buildProductWhatsAppUrl(product: Product, quantity = 1): string {
  const lines = [
    `Hello ${SITE_CONFIG.name}, I would like to inquire about:`,
    ``,
    `• Product: ${product.name}`,
    `• SKU: ${product.sku}`,
    `• Listed Price: ${formatPrice(product.price)}`,
    `• Quantity: ${quantity}`,
    ``,
    `Please confirm current availability and delivery details.`,
  ];

  return `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(
    lines.join("\n")
  )}`;
}

export function buildGeneralWhatsAppUrl(topic?: string, customMessage?: string): string {
  const lines = [
    `Hello ${SITE_CONFIG.name},`,
    topic ? `I would like to inquire about: ${topic}.` : `I would like to inquire about your IT hardware & solutions.`,
  ];

  if (customMessage?.trim()) {
    lines.push("", customMessage.trim());
  }

  return `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(
    lines.join("\n")
  )}`;
}
