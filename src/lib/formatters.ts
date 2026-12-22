import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import type { Cafe, CafeSettings, Order } from '../types/models';

export function formatMoney(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const PUBLIC_BASE_URL_KEY = 'cremastamp_public_base_url';

function normalizeOriginUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin.replace(/\/+$/, '');
    }
  } catch {
    // Fallback below if malformed
  }
  return trimmed;
}

export function getStoredPublicBaseUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    return normalizeOriginUrl(window.localStorage.getItem(PUBLIC_BASE_URL_KEY) || '');
  } catch {
    return '';
  }
}

export function setStoredPublicBaseUrl(raw: string): string {
  const cleaned = normalizeOriginUrl(raw);
  try {
    if (typeof window !== 'undefined') {
      if (cleaned) {
        window.localStorage.setItem(PUBLIC_BASE_URL_KEY, cleaned);
      } else {
        window.localStorage.removeItem(PUBLIC_BASE_URL_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

export function getPublicBaseUrl(): string {
  const override = getStoredPublicBaseUrl();
  if (override && /^https?:\/\//i.test(override)) {
    return normalizeOriginUrl(override);
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://cremastamp.com';
}

export function getCafeDirectMenuUrl(cafeId: string, includeQrParam = false): string {
  const origin = getPublicBaseUrl();
  return `${origin}/cafe/${encodeURIComponent(cafeId)}${includeQrParam ? '?qr=1' : ''}`;
}

export function getTableQrUrl(cafeId: string, tableNumber: number | string): string {
  const origin = getPublicBaseUrl();
  return `${origin}/cafe/${encodeURIComponent(cafeId)}?qr=1&table=${encodeURIComponent(String(tableNumber))}`;
}

export async function generateQrDataUrl(url: string, width = 512): Promise<string> {
  return QRCode.toDataURL(url, {
    width,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#2C1E16',
      light: '#FFFFFF',
    },
  });
}

export async function downloadCafeQrPng(cafe: Cafe): Promise<void> {
  const url = getCafeDirectMenuUrl(cafe.id, true);
  const dataUrl = await generateQrDataUrl(url, 1024);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${cafe.id}-menu-qr.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadTableQrPng(cafe: Cafe, tableNumber: number): Promise<void> {
  const url = getTableQrUrl(cafe.id, tableNumber);
  const dataUrl = await generateQrDataUrl(url, 1024);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${cafe.id}-table-${tableNumber}-qr.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadAllTablesQrPdf(cafe: Cafe, tableCount: number): Promise<void> {
  const safeCount = Math.max(1, Math.min(200, Math.floor(tableCount || 1)));
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const cols = 2;
  const rows = 2;
  const perPage = cols * rows;
  const cardW = 90;
  const cardH = 128;
  const marginX = 10;
  const marginY = 12;
  const gapX = 10;
  const gapY = 12;

  for (let i = 1; i <= safeCount; i++) {
    if (i > 1 && (i - 1) % perPage === 0) {
      doc.addPage();
    }
    const idx = (i - 1) % perPage;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const url = getTableQrUrl(cafe.id, i);
    const qrDataUrl = await generateQrDataUrl(url, 512);

    doc.setFillColor(250, 246, 240);
    doc.roundedRect(x, y, cardW, cardH, 5, 5, 'F');
    doc.setDrawColor(216, 204, 188);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, cardW, cardH, 5, 5, 'S');

    doc.setTextColor(44, 30, 22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(cafe.name.slice(0, 24), x + cardW / 2, y + 12, { align: 'center' });

    doc.setFillColor(74, 46, 27);
    doc.roundedRect(x + 22, y + 17, 46, 11, 3, 3, 'F');
    doc.setTextColor(250, 246, 240);
    doc.setFontSize(12);
    doc.text(`TABLE ${i}`, x + cardW / 2, y + 24.5, { align: 'center' });

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x + 15, y + 34, 60, 60, 4, 4, 'F');
    doc.addImage(qrDataUrl, 'PNG', x + 18, y + 37, 54, 54);

    doc.setTextColor(46, 111, 78);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Scan to View Menu & Order', x + cardW / 2, y + 104, { align: 'center' });

    doc.setTextColor(107, 71, 46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Auto-linked to Table ${i}`, x + cardW / 2, y + 111, { align: 'center' });
    doc.setFontSize(6.5);
    doc.setTextColor(139, 101, 75);
    doc.text('Powered by CremaStamp', x + cardW / 2, y + 120, { align: 'center' });
  }

  doc.save(`${cafe.id}-tables-1-to-${safeCount}-qr.pdf`);
}

export async function downloadCafeQrPdf(cafe: Cafe): Promise<void> {
  const url = getCafeDirectMenuUrl(cafe.id, true);
  const qrDataUrl = await generateQrDataUrl(url, 900);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });

  // Warm cream card background
  doc.setFillColor(250, 246, 240);
  doc.rect(0, 0, 148, 210, 'F');

  // Border frame
  doc.setDrawColor(232, 223, 211);
  doc.setLineWidth(0.8);
  doc.roundedRect(10, 10, 128, 190, 6, 6, 'S');

  // Cafe Header
  doc.setTextColor(44, 30, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(cafe.name, 74, 28, { align: 'center', maxWidth: 116 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(107, 71, 46);
  doc.text('Scan to view our live menu & order directly', 74, 38, { align: 'center' });

  // White QR holder
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(29, 48, 90, 90, 5, 5, 'F');
  doc.addImage(qrDataUrl, 'PNG', 34, 53, 80, 80);

  // Instructions
  doc.setTextColor(46, 111, 78);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Instant Digital Menu · Loyalty Stamps', 74, 154, { align: 'center' });

  doc.setTextColor(107, 71, 46);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(cafe.address, 74, 164, { align: 'center', maxWidth: 112 });
  doc.text(url, 74, 176, { align: 'center', maxWidth: 116 });

  doc.setFontSize(8);
  doc.setTextColor(139, 101, 75);
  doc.text('Powered by CremaStamp', 74, 192, { align: 'center' });

  doc.save(`${cafe.id}-table-qr-standee.pdf`);
}

export function downloadOrderBillPdf(order: Order, cafe: Cafe, settings?: CafeSettings): void {
  const sym = settings?.currencySymbol || '₹';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });

  let y = 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(cafe.name, 40, y, { align: 'center', maxWidth: 70 });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(cafe.address, 40, y, { align: 'center', maxWidth: 70 });
  y += 6;
  doc.text(`Ph: ${cafe.phone}`, 40, y, { align: 'center' });
  y += 5;

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Order #${order.orderNumber}`, 6, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(formatDateTime(order.createdAt), 74, y, { align: 'right' });
  y += 5;

  const idLabel = order.customerUsername ? ` (@${order.customerUsername})` : '';
  doc.text(`Customer: ${order.customerName}${idLabel}`, 6, y);
  y += 4.5;
  doc.text(
    `Type: ${order.orderType.replace('_', ' ').toUpperCase()}${order.tableNumber ? ` · Table ${order.tableNumber}` : ''}`,
    6,
    y
  );
  y += 5;

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text('Item', 6, y);
  doc.text('Qty', 50, y, { align: 'right' });
  doc.text('Amt', 74, y, { align: 'right' });
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  for (const item of order.items) {
    doc.text(item.name.slice(0, 26), 6, y);
    doc.text(String(item.quantity), 50, y, { align: 'right' });
    doc.text(formatMoney(item.lineTotal, sym), 74, y, { align: 'right' });
    y += 4.5;
  }

  doc.line(5, y, 75, y);
  y += 5;

  if (settings?.gstEnabled && settings.gstNumber) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`GSTIN: ${settings.gstNumber}`, 40, y, { align: 'center' });
    y += 4.5;
  }

  const row = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8);
    doc.text(label, 6, y);
    doc.text(val, 74, y, { align: 'right' });
    y += 4.8;
  };

  row('Subtotal', formatMoney(order.subtotal, sym));
  if (order.discountAmount > 0) {
    row(`Discount${order.discountCode ? ` (${order.discountCode})` : ''}`, `-${formatMoney(order.discountAmount, sym)}`);
  }
  if (order.taxAmount > 0) {
    row(settings?.gstEnabled ? `GST (${settings.taxPercent}%)` : 'Taxes', formatMoney(order.taxAmount, sym));
  }
  if (order.serviceChargeAmount > 0) row('Service Charge', formatMoney(order.serviceChargeAmount, sym));
  if (order.deliveryFee > 0) row('Delivery Fee', formatMoney(order.deliveryFee, sym));

  y += 1;
  doc.line(5, y, 75, y);
  y += 5;
  row('TOTAL', formatMoney(order.total, sym), true);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `Payment Mode: ${order.paymentMethod.toUpperCase()} (${order.paymentStatus.toUpperCase()})`,
    6,
    y
  );
  if (order.customerUsername) {
    y += 4.2;
    doc.text(`Customer ID: @${order.customerUsername}`, 6, y);
  }
  y += 7;
  doc.text('Thank you for visiting! Collect loyalty stamps with CremaStamp.', 40, y, {
    align: 'center',
    maxWidth: 68,
  });

  doc.save(`Bill-${order.orderNumber}.pdf`);
}

export function printThermalKot(order: Order, cafe: Cafe): void {
  const kotDoc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [58, 160] });
  let y = 8;
  kotDoc.setFont('helvetica', 'bold');
  kotDoc.setFontSize(11);
  kotDoc.text('KITCHEN ORDER TICKET', 29, y, { align: 'center' });
  y += 5;
  kotDoc.setFontSize(8.5);
  kotDoc.text(cafe.name.slice(0, 26), 29, y, { align: 'center' });
  y += 5;
  kotDoc.line(3, y, 55, y);
  y += 4.5;
  kotDoc.setFont('helvetica', 'bold');
  kotDoc.setFontSize(9);
  kotDoc.text(`KOT: ${order.kotNumber || order.orderNumber}`, 3, y);
  y += 4.5;
  kotDoc.setFont('helvetica', 'normal');
  kotDoc.setFontSize(7.5);
  kotDoc.text(`Order: ${order.orderNumber}`, 3, y);
  kotDoc.text(formatDateTime(order.createdAt), 55, y, { align: 'right' });
  y += 4.2;
  kotDoc.text(
    `${order.orderType.replace('_', ' ').toUpperCase()}${order.tableNumber ? ` · TABLE ${order.tableNumber}` : ''}`,
    3,
    y
  );
  y += 4.2;
  kotDoc.text(`Guest: ${order.customerName}${order.customerUsername ? ` (@${order.customerUsername})` : ''}`, 3, y);
  y += 4;
  kotDoc.line(3, y, 55, y);
  y += 4.5;

  kotDoc.setFont('helvetica', 'bold');
  kotDoc.text('QTY', 3, y);
  kotDoc.text('ITEM', 12, y);
  y += 4;
  kotDoc.setFont('helvetica', 'normal');

  for (const item of order.items) {
    const label = `${item.name}${item.portion ? ` (${item.portion.toUpperCase()})` : ''}`;
    kotDoc.setFont('helvetica', 'bold');
    kotDoc.text(String(item.quantity), 4, y);
    kotDoc.setFont('helvetica', 'normal');
    kotDoc.text(label.slice(0, 24), 12, y);
    y += 4;
    if (item.selectedCustomisations?.length) {
      kotDoc.setFontSize(6.5);
      kotDoc.text(`  ${item.selectedCustomisations.map((c) => c.optionLabel).join(', ')}`, 12, y);
      kotDoc.setFontSize(7.5);
      y += 3.5;
    }
    if (item.specialInstructions) {
      kotDoc.setFontSize(6.5);
      kotDoc.text(`  Note: ${item.specialInstructions.slice(0, 28)}`, 12, y);
      kotDoc.setFontSize(7.5);
      y += 3.5;
    }
  }

  if (order.specialInstructions) {
    y += 2;
    kotDoc.line(3, y, 55, y);
    y += 4;
    kotDoc.setFont('helvetica', 'bold');
    kotDoc.setFontSize(7);
    kotDoc.text(`Note: ${order.specialInstructions}`, 3, y, { maxWidth: 52 });
  }

  kotDoc.autoPrint();
  kotDoc.save(`KOT-${order.kotNumber || order.orderNumber}.pdf`);
}

export function downloadCsvReport(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function copyToClipboardSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function openExternalUrlNewTab(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
