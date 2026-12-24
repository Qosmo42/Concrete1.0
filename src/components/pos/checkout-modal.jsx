"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/shared/modal";
import { usePreferences } from "@/hooks/use-preferences";
import { formatCurrency, parseMinorUnits } from "@/lib/currency";

function minorUnitsInput(value) {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

const errorTranslations = {
  validation_error: "checkoutInvalidRequest",
  product_not_found: "checkoutMissingProduct",
  inactive_product: "checkoutInactiveProduct",
  insufficient_stock: "checkoutInsufficientStock",
  price_changed: "checkoutPriceChanged",
  insufficient_payment: "checkoutInsufficientPayment",
  invalid_discount: "checkoutInvalidDiscount",
  invalid_total: "checkoutInvalidTotal",
  duplicate_request_conflict: "checkoutDuplicateConflict",
  concurrent_checkout_conflict: "checkoutConcurrentConflict",
  database_unavailable: "checkoutDatabaseUnavailable",
  internal_error: "checkoutUnknownError",
};

export function CheckoutModal({ open, ...props }) {
  if (!open) return null;
  return <OpenCheckoutModal {...props} />;
}

function OpenCheckoutModal({
  items,
  totals,
  discount,
  discountInvalid,
  onClose,
  onComplete,
  onReviewPrices,
}) {
  const { t, language } = usePreferences();
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [receivedState, setReceivedState] = useState(() => ({
    value: minorUnitsInput(totals.grandTotalMinor),
    touched: false,
  }));
  const receivedTouched = receivedState.touched;
  const amountReceived = receivedTouched
    ? receivedState.value
    : minorUnitsInput(totals.grandTotalMinor);
  const [submitting, setSubmitting] = useState(false);
  const [errorCode, setErrorCode] = useState("");
  const [changedProducts, setChangedProducts] = useState([]);
  const [pricesReviewed, setPricesReviewed] = useState(false);
  const requestId = useRef(null);
  const receivedMinor = parseMinorUnits(amountReceived);
  const cashInvalid = paymentMethod === "CASH" && (
    receivedMinor === null || receivedMinor < totals.grandTotalMinor
  );
  const changeMinor = paymentMethod === "CASH" && receivedMinor !== null
    ? Math.max(0, receivedMinor - totals.grandTotalMinor)
    : 0;

  async function submit(event) {
    event.preventDefault();
    if (!items.length || discountInvalid || cashInvalid || submitting) {
      if (cashInvalid) setErrorCode("amountReceivedMinor");
      return;
    }

    setSubmitting(true);
    setErrorCode("");
    try {
      requestId.current ??= globalThis.crypto.randomUUID();
      const body = {
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          expectedPriceMinor: item.unitPriceMinor,
        })),
        discountType: discount.type,
        discountValue: discount.value,
        paymentMethod,
        ...(paymentMethod === "CASH" ? { amountReceivedMinor: receivedMinor } : {}),
        checkoutRequestId: requestId.current,
      };
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        setErrorCode(errorTranslations[result.error] ? result.error : "internal_error");
        if (result.error === "price_changed") {
          setChangedProducts(result.changedProducts ?? []);
          setPricesReviewed(false);
        }
        return;
      }
      if (!result.sale?.id) {
        setErrorCode("internal_error");
        return;
      }
      await onComplete(result.sale);
    } catch (error) {
      if (error instanceof TypeError || error instanceof Error) {
        setErrorCode("network_error");
      } else {
        setErrorCode("internal_error");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function reviewPrices() {
    setSubmitting(true);
    try {
      await onReviewPrices();
      setPricesReviewed(true);
      setErrorCode("");
    } catch {
      setErrorCode("price_review_failure");
    } finally {
      setSubmitting(false);
    }
  }

  const errorKey = errorTranslations[errorCode];
  const errorMessage = errorKey ? t[errorKey] : errorCode === "network_error"
    ? t.networkError
    : errorCode === "price_review_failure"
      ? t.priceReviewFailure
      : errorCode === "amountReceivedMinor"
        ? t.cashAmountInvalid
        : "";

  return (
    <Modal
      open
      title={t.checkoutTitle}
      onClose={onClose}
      closeDisabled={submitting}
      size="max-w-2xl"
    >
      <form className="space-y-5" onSubmit={submit}>
        <p className="text-sm text-muted-foreground">{t.checkoutSummary}</p>
        <section aria-label={t.checkoutProducts} className="max-h-52 space-y-2 overflow-y-auto rounded-xl border p-3">
          {items.map((item) => (
            <div key={item.productId} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{language === "ar" ? item.nameAr : item.name}</p>
                <p className="text-xs text-muted-foreground" dir="ltr">{item.sku} · {item.quantity} × {formatCurrency(item.unitPriceMinor, language)}</p>
              </div>
              <span className="shrink-0 font-semibold">{formatCurrency(item.unitPriceMinor * item.quantity, language)}</span>
            </div>
          ))}
        </section>

        <dl className="space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
          <div className="flex justify-between gap-3"><dt>{t.subtotal}</dt><dd>{formatCurrency(totals.subtotalMinor, language)}</dd></div>
          <div className="flex justify-between gap-3"><dt>{t.discountAmount}</dt><dd>−{formatCurrency(totals.discountMinor, language)}</dd></div>
          <div className="flex justify-between gap-3 border-t pt-2 text-base font-bold"><dt>{t.grandTotal}</dt><dd>{formatCurrency(totals.grandTotalMinor, language)}</dd></div>
          <div className="flex justify-between gap-3 text-xs text-muted-foreground"><dt>{t.quantityCount}</dt><dd>{totals.totalQuantity}</dd></div>
        </dl>

        <label className="grid gap-1.5 text-sm font-medium">
          {t.paymentMethod}
          <select
            value={paymentMethod}
            onChange={(event) => {
              setPaymentMethod(event.target.value);
              setErrorCode("");
            }}
            className="h-11 rounded-xl border bg-background px-3 font-normal"
          >
            <option value="CASH">{t.cash}</option>
            <option value="CARD">{t.card}</option>
            <option value="OTHER">{t.other}</option>
          </select>
        </label>

        {paymentMethod === "CASH" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid content-start gap-1.5 text-sm">
              <label htmlFor="cash-amount-received" className="font-medium">{t.amountReceived}</label>
              <input
                id="cash-amount-received"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={amountReceived}
                aria-invalid={Boolean(cashInvalid && receivedTouched)}
                aria-describedby={cashInvalid && receivedTouched ? "cash-amount-error" : undefined}
                onChange={(event) => {
                  setReceivedState({ value: event.target.value, touched: true });
                  setErrorCode("");
                }}
                className="h-11 rounded-xl border bg-background px-3"
              />
              {cashInvalid && receivedTouched && (
                <span id="cash-amount-error" role="alert" className="text-xs text-red-700 dark:text-red-300">{t.cashAmountInvalid}</span>
              )}
            </div>
            <div className="grid content-end gap-1.5 text-sm">
              <span className="font-medium">{t.changeDue}</span>
              <p className="flex h-11 items-center rounded-xl border bg-muted/50 px-3 font-semibold" aria-live="polite">
                {formatCurrency(changeMinor, language)}
              </p>
            </div>
          </div>
        ) : (
          <p className="flex justify-between gap-3 rounded-xl border bg-muted/40 px-3 py-3 text-sm">
            <span>{t.amountCollectedExternally}</span>
            <strong>{formatCurrency(totals.grandTotalMinor, language)}</strong>
          </p>
        )}

        {discountInvalid && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{t.checkoutInvalidDiscount}</p>}
        {errorMessage && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{errorMessage}</p>}
        {changedProducts.length > 0 && (
          <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            {changedProducts.map((product) => (
              <p key={product.productId}>
                {language === "ar" ? product.nameAr : product.name}: {formatCurrency(product.expectedPriceMinor, language)} → {formatCurrency(product.currentPriceMinor, language)}
              </p>
            ))}
            {pricesReviewed && <p role="status">{t.pricesRefreshed}</p>}
            <Button type="button" variant="outline" className="min-h-10" disabled={submitting} onClick={reviewPrices}>
              {t.reviewUpdatedPrices}
            </Button>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" disabled={submitting} onClick={onClose}>{t.cancel}</Button>
          <Button type="submit" className="min-h-11" disabled={!items.length || submitting || discountInvalid || cashInvalid}>
            {submitting ? t.saleProcessing : t.confirmSale}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
