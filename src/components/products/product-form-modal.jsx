"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/shared/modal";
import { usePreferences } from "@/hooks/use-preferences";
import { parseMinorUnits } from "@/lib/currency";
import { validateProductInput } from "@/lib/product-validation";

function minorUnitsToInput(value) {
  const whole = Math.floor(value / 100);
  const fraction = String(value % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

function errorLabel(error, t) {
  const messages = {
    required: t.validationRequired,
    empty_update: t.validationRequired,
    invalid_string: t.validationString,
    too_long: t.validationTooLong,
    invalid_price: t.validationPrice,
    invalid_quantity: t.validationQuantity,
    invalid_status: t.validationString,
    unknown_field: t.validationString,
  };
  return messages[error] ?? t.validationString;
}

export function ProductFormModal({ product, categories, onClose, onSaved }) {
  const { t, language } = usePreferences();
  const [values, setValues] = useState(() => ({
    name: product?.name ?? "",
    nameAr: product?.nameAr ?? "",
    sku: product?.sku ?? "",
    barcode: product?.barcode ?? "",
    description: product?.description ?? "",
    categoryId: product?.categoryId ?? "",
    price: product ? minorUnitsToInput(product.priceMinor) : "",
    stock: String(product?.stockQuantity ?? 0),
    isActive: product?.isActive ?? true,
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  function change(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
    setFormError("");
  }

  async function submit(event) {
    event.preventDefault();
    const priceMinor = parseMinorUnits(values.price);
    const stockQuantity = values.stock.trim() === "" ? Number.NaN : Number(values.stock);
    const payload = {
      name: values.name,
      nameAr: values.nameAr,
      sku: values.sku,
      barcode: values.barcode || null,
      description: values.description || null,
      categoryId: values.categoryId,
      priceMinor,
      stockQuantity,
      isActive: values.isActive,
    };
    const validation = validateProductInput(payload, { partial: Boolean(product) });
    if (priceMinor === null) validation.errors.priceMinor = "invalid_price";
    if (Object.keys(validation.errors).length) {
      setErrors(validation.errors);
      setFormError(t.productValidationTitle);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(product ? `/api/products/${product.id}` : "/api/products", {
        method: product ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.error === "duplicate_sku") setErrors({ sku: "duplicate_sku" });
        else if (result.error === "duplicate_barcode") setErrors({ barcode: "duplicate_barcode" });
        else if (result.error === "validation_error") setErrors(result.fields ?? {});
        else if (result.error === "invalid_category") setErrors({ categoryId: "invalid_category" });
        else setFormError(t.productSaveError);
        return;
      }
      onSaved(product ? t.productUpdated : t.productCreated);
    } catch {
      setFormError(t.networkError);
    } finally {
      setSaving(false);
    }
  }

  const fieldError = (field) => {
    const code = errors[field];
    if (!code) return null;
    if (code === "duplicate_sku") return t.duplicateSKU;
    if (code === "duplicate_barcode") return t.duplicateBarcode;
    if (code === "invalid_category") return t.validationCategory;
    return errorLabel(code, t);
  };
  const title = product ? t.editProduct : t.addProduct;

  return (
    <Modal open title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit} noValidate>
        {formError && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{formError}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">
            {t.productName}<RequiredLabel />
            <input
              autoFocus
              required
              maxLength={120}
              dir="auto"
              value={values.name}
              onChange={(event) => change("name", event.target.value)}
              placeholder={t.enterProductName}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "product-name-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 font-normal"
            />
            {fieldError("name") && <FieldError id="product-name-error">{fieldError("name")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.productNameAr}<RequiredLabel />
            <input
              required
              maxLength={120}
              lang="ar"
              dir="auto"
              value={values.nameAr}
              onChange={(event) => change("nameAr", event.target.value)}
              placeholder={t.enterProductNameAr}
              aria-invalid={Boolean(errors.nameAr)}
              aria-describedby={errors.nameAr ? "product-name-ar-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 font-normal"
            />
            {fieldError("nameAr") && <FieldError id="product-name-ar-error">{fieldError("nameAr")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.sku}<RequiredLabel />
            <input
              required
              maxLength={64}
              dir="ltr"
              value={values.sku}
              onChange={(event) => change("sku", event.target.value)}
              placeholder={t.enterSKU}
              aria-invalid={Boolean(errors.sku)}
              aria-describedby={errors.sku ? "product-sku-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 text-start font-normal"
            />
            {fieldError("sku") && <FieldError id="product-sku-error">{fieldError("sku")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.barcode} <span className="text-xs font-normal text-muted-foreground">({t.optional})</span>
            <input
              maxLength={64}
              dir="ltr"
              value={values.barcode}
              onChange={(event) => change("barcode", event.target.value)}
              placeholder={t.enterBarcode}
              aria-invalid={Boolean(errors.barcode)}
              aria-describedby={errors.barcode ? "product-barcode-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 text-start font-normal"
            />
            {fieldError("barcode") && <FieldError id="product-barcode-error">{fieldError("barcode")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.category}<RequiredLabel />
            <select
              required
              value={values.categoryId}
              onChange={(event) => change("categoryId", event.target.value)}
              aria-invalid={Boolean(errors.categoryId)}
              aria-describedby={errors.categoryId ? "product-category-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 font-normal"
            >
              <option value="">{t.chooseCategory}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {language === "ar" ? category.nameAr : category.name}
                </option>
              ))}
            </select>
            {fieldError("categoryId") && <FieldError id="product-category-error">{fieldError("categoryId")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.sellingPrice}<RequiredLabel />
            <div className="relative">
              <input
                required
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={values.price}
                onChange={(event) => change("price", event.target.value)}
                placeholder={t.enterSellingPrice}
                aria-invalid={Boolean(errors.priceMinor)}
                aria-describedby={errors.priceMinor ? "product-price-error" : undefined}
                className="h-11 w-full rounded-xl border bg-background px-3 ps-10 text-start font-normal"
              />
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₪</span>
            </div>
            {fieldError("priceMinor") && <FieldError id="product-price-error">{fieldError("priceMinor")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.stockQuantity}<RequiredLabel />
            <input
              required
              type="number"
              min="0"
              max="2000000000"
              step="1"
              inputMode="numeric"
              value={values.stock}
              onChange={(event) => change("stock", event.target.value)}
              placeholder={t.enterStock}
              aria-invalid={Boolean(errors.stockQuantity)}
              aria-describedby={errors.stockQuantity ? "product-stock-error" : undefined}
              className="h-11 min-w-0 rounded-xl border bg-background px-3 font-normal"
            />
            {fieldError("stockQuantity") && <FieldError id="product-stock-error">{fieldError("stockQuantity")}</FieldError>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.productStatus}
            <select
              value={values.isActive ? "active" : "inactive"}
              onChange={(event) => change("isActive", event.target.value === "active")}
              className="h-11 rounded-xl border bg-background px-3 font-normal"
            >
              <option value="active">{t.active}</option>
              <option value="inactive">{t.inactive}</option>
            </select>
          </label>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">
          {t.description} <span className="text-xs font-normal text-muted-foreground">({t.optional})</span>
          <textarea
            rows={3}
            maxLength={1000}
            dir="auto"
            value={values.description}
            onChange={(event) => change("description", event.target.value)}
            className="min-w-0 resize-y rounded-xl border bg-background px-3 py-2 font-normal"
          />
        </label>
        {!categories.length && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">{t.noCategories}</p>}
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>{t.cancel}</Button>
          <Button type="submit" className="min-h-11" disabled={saving || !categories.length}>
            {saving ? t.loadingProducts : t.saveProduct}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RequiredLabel({ t }) {
  return <span className="ms-1 text-red-600" aria-hidden="true">*</span>;
}

function FieldError({ id, children }) {
  return <span id={id} className="text-xs font-normal text-red-700 dark:text-red-300">{children}</span>;
}
