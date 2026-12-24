"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  CheckCircle,
  Copy,
  CreditCard,
  QrCode,
  Storefront,
  Truck,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { type CartLine, useCart } from "@/context/cart-context";
import {
  BATCH_SCHEDULE,
  BOX_CONFIGS,
  formatIDR,
  MENU_ITEMS,
  OUTLET_ADDRESS,
  WHATSAPP_NUMBER,
} from "@/data/menu";
import { cn } from "cn";

type DeliveryMethod = "instant" | "pickup";
type PaymentMethod = "qris" | "bca" | "cod";

interface OrderSubmission {
  orderCode: string;
  customerName: string;
  whatsapp: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  batchTime: string;
  note: string;
  paymentMethod: PaymentMethod;
  lines: CartLine[];
  subtotal: number;
}

interface FormErrors {
  customerName?: string;
  whatsapp?: string;
  address?: string;
}

export function CheckoutDialog() {
  const { lines, subtotal, checkoutOpen, setCheckoutOpen, clearCart } =
    useCart();

  const itemMap = useMemo(
    () => new Map(MENU_ITEMS.map((item) => [item.id, item])),
    []
  );

  const [customerName, setCustomerName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>("instant");
  const [address, setAddress] = useState("");
  const [batchTime, setBatchTime] = useState(BATCH_SCHEDULE[1].time);
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("qris");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submittedOrder, setSubmittedOrder] = useState<OrderSubmission | null>(
    null
  );
  const [paymentSimulatedPaid, setPaymentSimulatedPaid] = useState(false);

  const errorSummaryRef = useRef<HTMLDivElement>(null);

  const resetDialogState = () => {
    setSubmittedOrder(null);
    setPaymentSimulatedPaid(false);
    setErrors({});
  };

  const handleOpenChange = (open: boolean) => {
    setCheckoutOpen(open);
    if (!open) {
      resetDialogState();
    }
  };

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (customerName.trim().length < 2) {
      nextErrors.customerName = "Masukkan nama pemesan minimal 2 huruf.";
    }
    const cleanPhone = whatsapp.replace(/[^\d+]/g, "");
    if (!/^(\+62|62|0)8[0-9]{7,12}$/.test(cleanPhone)) {
      nextErrors.whatsapp =
        "Masukkan nomor WhatsApp Indonesia yang valid (contoh: 081234567890).";
    }
    if (deliveryMethod === "instant" && address.trim().length < 10) {
      nextErrors.address =
        "Masukkan alamat pengantaran lengkap termasuk patokan atau nomor rumah.";
    }
    return nextErrors;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => {
        errorSummaryRef.current?.focus();
      });
      return;
    }

    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const snapshot: OrderSubmission = {
      orderCode: `DT-${randomNum}`,
      customerName: customerName.trim(),
      whatsapp: whatsapp.trim(),
      deliveryMethod,
      address: address.trim(),
      batchTime,
      note: note.trim(),
      paymentMethod,
      lines: [...lines],
      subtotal,
    };

    setSubmittedOrder(snapshot);
    setPaymentSimulatedPaid(false);
    clearCart();
    toast.success(`Pesanan ${snapshot.orderCode} berhasil dibuat`);
  };

  const buildWhatsappUrl = (order: OrderSubmission): string => {
    const itemLines = order.lines
      .map((line) => {
        if (line.kind === "single") {
          const item = itemMap.get(line.menuItemId);
          if (!item) return "";
          return `- ${line.quantity}x ${item.name} (${formatIDR(
            item.price * line.quantity
          )})`;
        }
        const config = BOX_CONFIGS[line.boxId];
        const inside = Object.entries(line.items)
          .map(([id, qty]) => {
            const found = itemMap.get(id);
            return found ? `${qty}x ${found.name}` : "";
          })
          .filter(Boolean)
          .join(", ");
        return `- ${line.quantity}x ${config.label} [${inside}] (${formatIDR(
          line.unitPrice * line.quantity
        )})`;
      })
      .filter(Boolean)
      .join("\n");

    const paymentLabel =
      order.paymentMethod === "qris"
        ? "QRIS Instan"
        : order.paymentMethod === "bca"
        ? "Transfer Bank BCA"
        : "Bayar di Tempat";

    const deliveryLabel =
      order.deliveryMethod === "instant"
        ? `Antar Instan ke: ${order.address}`
        : `Ambil di Outlet (${OUTLET_ADDRESS})`;

    const message = [
      `Halo Donat Tempo, saya ingin konfirmasi pesanan:`,
      `Kode Pesanan: ${order.orderCode}`,
      `Nama: ${order.customerName}`,
      `No. WhatsApp: ${order.whatsapp}`,
      `Batch Goreng: ${order.batchTime} WIB`,
      deliveryLabel,
      `Metode Pembayaran: ${paymentLabel}${
        paymentSimulatedPaid ? " (Simulasi Lunas)" : ""
      }`,
      "",
      "Rincian Pesanan:",
      itemLines,
      "",
      `Total: ${formatIDR(order.subtotal)}`,
      order.note ? `Catatan Kartu: ${order.note}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      message
    )}`;
  };

  const errorEntries = Object.entries(errors) as [keyof FormErrors, string][];

  return (
    <Dialog open={checkoutOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl p-6">
        {submittedOrder ? (
          <div className="space-y-5">
            <DialogHeader>
              <div className="flex items-center gap-2.5 text-primary-text">
                <CheckCircle size={24} weight="fill" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  Pesanan Terdaftar
                </span>
              </div>
              <DialogTitle className="text-2xl font-bold">
                Kode {submittedOrder.orderCode}
              </DialogTitle>
              <DialogDescription>
                Simulasi pembayaran tersedia di bawah, lalu kirim ringkasan ke
                WhatsApp dapur untuk konfirmasi batch goreng.
              </DialogDescription>
            </DialogHeader>

            {/* Simulated Payment Box */}
            <div className="rounded-2xl border border-border bg-surface/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Status Simulasi Pembayaran
                </span>
                <span
                  className={cn(
                    "rounded-full px-3 py-0.5 text-xs font-semibold",
                    paymentSimulatedPaid
                      ? "bg-accent-soft text-primary-text"
                      : "bg-card text-foreground border border-border"
                  )}
                >
                  {paymentSimulatedPaid
                    ? "Pembayaran Terverifikasi"
                    : "Menunggu Pembayaran"}
                </span>
              </div>

              {submittedOrder.paymentMethod === "qris" && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card p-5 text-center">
                  <div className="rounded-xl border border-border bg-surface p-3 text-foreground">
                    <QrCode size={84} weight="regular" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      QRIS Donat Tempo Cipete
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                      Nominal: {formatIDR(submittedOrder.subtotal)}
                    </p>
                  </div>
                </div>
              )}

              {submittedOrder.paymentMethod === "bca" && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      BCA Virtual Account (Simulasi)
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-foreground tabular-nums">
                      8801 0812 8471 9280
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText("8801081284719280");
                      toast.success("Nomor VA disalin");
                    }}
                  >
                    <Copy size={14} weight="regular" aria-hidden="true" />
                    <span>Salin</span>
                  </Button>
                </div>
              )}

              {submittedOrder.paymentMethod === "cod" && (
                <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
                  Siapkan pembayaran tunai atau QRIS di kasir saat pesanan
                  diambil atau diterima.
                </div>
              )}

              {!paymentSimulatedPaid && (
                <Button
                  type="button"
                  variant="soft"
                  className="w-full"
                  onClick={() => {
                    setPaymentSimulatedPaid(true);
                    toast.success("Simulasi pembayaran berhasil diverifikasi");
                  }}
                >
                  <CreditCard size={17} weight="regular" aria-hidden="true" />
                  <span>Konfirmasi Pembayaran (Simulasi)</span>
                </Button>
              )}
            </div>

            {/* Order Receipt */}
            <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Pemesan</span>
                <span className="font-medium text-foreground">
                  {submittedOrder.customerName}
                </span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Batch pilihan</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {submittedOrder.batchTime} WIB
                </span>
              </div>
              <Separator />
              <div className="space-y-1.5">
                {submittedOrder.lines.map((line) => {
                  if (line.kind === "single") {
                    const item = itemMap.get(line.menuItemId);
                    if (!item) return null;
                    return (
                      <div
                        key={line.key}
                        className="flex justify-between text-xs"
                      >
                        <span className="text-foreground">
                          {line.quantity}x {item.name}
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {formatIDR(item.price * line.quantity)}
                        </span>
                      </div>
                    );
                  }
                  const config = BOX_CONFIGS[line.boxId];
                  return (
                    <div key={line.key} className="space-y-0.5 text-xs">
                      <div className="flex justify-between">
                        <span className="font-medium text-foreground">
                          {line.quantity}x {config.label}
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {formatIDR(line.unitPrice * line.quantity)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <Separator />
              <div className="flex justify-between font-semibold">
                <span>Total</span>
                <span className="font-mono text-base tabular-nums">
                  {formatIDR(submittedOrder.subtotal)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <a
                href={buildWhatsappUrl(submittedOrder)}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "flex-1"
                )}
              >
                <WhatsappLogo size={18} weight="fill" aria-hidden="true" />
                <span>Kirim Pesanan ke WhatsApp</span>
              </a>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => handleOpenChange(false)}
              >
                Selesai
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold">
                Ringkasan & Pembayaran
              </DialogTitle>
              <DialogDescription>
                Lengkapi data pemesan untuk menjadwalkan batch penggorengan
                Anda.
              </DialogDescription>
            </DialogHeader>

            {errorEntries.length > 0 && (
              <div
                ref={errorSummaryRef}
                tabIndex={-1}
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive"
              >
                <p className="font-semibold">
                  Mohon periksa kolom berikut sebelum melanjutkan:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {errorEntries.map(([field, msg]) => (
                    <li key={field}>
                      <a
                        href={`#checkout-${field}`}
                        className="underline underline-offset-2"
                      >
                        {msg}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="checkout-customerName">Nama Pemesan</Label>
                <Input
                  id="checkout-customerName"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Nadia Prameswari"
                  aria-invalid={Boolean(errors.customerName)}
                />
                {errors.customerName && (
                  <p className="text-xs text-destructive">
                    {errors.customerName}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="checkout-whatsapp">Nomor WhatsApp</Label>
                <Input
                  id="checkout-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="081234567890"
                  aria-invalid={Boolean(errors.whatsapp)}
                />
                {errors.whatsapp && (
                  <p className="text-xs text-destructive">{errors.whatsapp}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Metode Pengambilan</Label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeliveryMethod("instant")}
                  aria-pressed={deliveryMethod === "instant"}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left text-sm transition-colors",
                    deliveryMethod === "instant"
                      ? "border-primary bg-accent-soft text-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Truck
                    size={18}
                    weight="regular"
                    aria-hidden="true"
                    className="shrink-0 text-primary-text"
                  />
                  <span className="font-medium">Antar Instan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryMethod("pickup")}
                  aria-pressed={deliveryMethod === "pickup"}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left text-sm transition-colors",
                    deliveryMethod === "pickup"
                      ? "border-primary bg-accent-soft text-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Storefront
                    size={18}
                    weight="regular"
                    aria-hidden="true"
                    className="shrink-0 text-primary-text"
                  />
                  <span className="font-medium">Ambil di Outlet</span>
                </button>
              </div>
            </div>

            {deliveryMethod === "instant" ? (
              <div className="space-y-2">
                <Label htmlFor="checkout-address">Alamat Pengantaran</Label>
                <Textarea
                  id="checkout-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Jalan, nomor rumah atau gedung, dan patokan untuk kurir..."
                  aria-invalid={Boolean(errors.address)}
                />
                {errors.address && (
                  <p className="text-xs text-destructive">{errors.address}</p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-surface/60 p-3.5 text-xs leading-relaxed text-muted-foreground">
                Ambil pesanan Anda di konter Cipete ({OUTLET_ADDRESS}) sesuai
                jam batch yang dipilih.
              </div>
            )}

            <div className="space-y-2.5">
              <Label>Pilih Jadwal Batch Goreng</Label>
              <RadioGroup
                value={batchTime}
                onValueChange={(val) => {
                  if (typeof val === "string") setBatchTime(val);
                }}
                className="grid grid-cols-2 gap-2.5"
              >
                {BATCH_SCHEDULE.map((slot) => (
                  <label
                    key={slot.time}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-xs transition-colors",
                      batchTime === slot.time
                        ? "border-primary bg-accent-soft"
                        : "border-border bg-card"
                    )}
                  >
                    <RadioGroupItem value={slot.time} />
                    <div>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {slot.time} WIB
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {slot.title}
                      </p>
                    </div>
                  </label>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2.5">
              <Label>Metode Pembayaran</Label>
              <RadioGroup
                value={paymentMethod}
                onValueChange={(val) => {
                  if (typeof val === "string") {
                    setPaymentMethod(val as PaymentMethod);
                  }
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                {[
                  { value: "qris", label: "QRIS Instan" },
                  { value: "bca", label: "Transfer BCA" },
                  { value: "cod", label: "Bayar di Tempat" },
                ].map((opt) => (
                  <label
                    key={opt.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-medium transition-colors",
                      paymentMethod === opt.value
                        ? "border-primary bg-accent-soft text-foreground"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    <RadioGroupItem value={opt.value} />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label htmlFor="checkout-note">
                Catatan Kartu Ucapan (Opsional)
              </Label>
              <Input
                id="checkout-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Tulis pesan singkat jika pesanan berupa bingkisan..."
              />
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <div>
                <p className="text-xs text-muted-foreground">Total bayar</p>
                <p className="font-mono text-lg font-bold text-foreground tabular-nums">
                  {formatIDR(subtotal)}
                </p>
              </div>
              <Button type="submit" size="lg" disabled={lines.length === 0}>
                Buat Pesanan
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
