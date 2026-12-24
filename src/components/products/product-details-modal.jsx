"use client";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/shared/modal";
import { ProductStatus, StockStatus } from "@/components/products/product-status";
import { usePreferences } from "@/hooks/use-preferences";
import { formatCurrency } from "@/lib/currency";

export function ProductDetailsModal({ product, onClose, onEdit, onDeactivate }) {
  const { t, language } = usePreferences();
  if (!product) return null;
  const details = [
    [t.productName, product.name],
    [t.productNameAr, product.nameAr],
    [t.sku, product.sku],
    [t.barcode, product.barcode || "—"],
    [t.category, language === "ar" ? product.category?.nameAr : product.category?.name],
    [t.sellingPrice, formatCurrency(product.priceMinor, language)],
    [t.stockQuantity, String(product.stockQuantity)],
    [t.productStatus, product.isActive ? t.active : t.inactive],
  ];

  return (
    <Modal open title={t.productDetails} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="break-words text-xl font-bold">{language === "ar" ? product.nameAr : product.name}</h3>
            <p className="mt-1 break-all text-sm text-muted-foreground" dir="ltr">{product.sku}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StockStatus quantity={product.stockQuantity} />
            <ProductStatus active={product.isActive} />
          </div>
        </div>
        <dl className="grid gap-3 rounded-xl bg-muted/50 p-4 sm:grid-cols-2">
          {details.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words text-sm font-medium">{value || "—"}</dd>
            </div>
          ))}
          {product.description && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">{t.description}</dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm">{product.description}</dd>
            </div>
          )}
        </dl>
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          {product.isActive && (
            <Button type="button" variant="outline" className="min-h-11" onClick={onDeactivate}>
              {t.deactivate}
            </Button>
          )}
          <Button type="button" className="min-h-11" onClick={onEdit}>{t.edit}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function DeactivateProductModal({ product, busy, onClose, onConfirm }) {
  const { t } = usePreferences();
  return (
    <Modal open={Boolean(product)} title={t.deactivateProduct} onClose={onClose} size="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-6 text-muted-foreground">{t.deactivateDescription}</p>
        {product && <p className="font-semibold">{product.name}</p>}
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>{t.cancel}</Button>
          <Button type="button" variant="destructive" className="min-h-11" disabled={busy} onClick={onConfirm}>
            {t.confirmDeactivation}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
