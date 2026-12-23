"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EMPTY_PRODUCT_FORM,
  productFormSchema,
  type ProductFormValues,
} from "@/lib/dashboard";
import { cn } from "@/lib/utils";

interface ProductFormProps {
  mode: "create" | "edit";
  initialValues?: ProductFormValues;
  serverError: string | null;
  onSubmit: (values: ProductFormValues) => Promise<void>;
  onCancel: () => void;
}

const textareaClass =
  "flex min-h-[96px] w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-[var(--accent-danger)]">
      {message}
    </p>
  );
}

export function ProductForm({
  mode,
  initialValues,
  serverError,
  onSubmit,
  onCancel,
}: ProductFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: initialValues ?? EMPTY_PRODUCT_FORM,
  });

  useEffect(() => {
    reset(initialValues ?? EMPTY_PRODUCT_FORM);
  }, [initialValues, reset]);

  const prefix = `product-${mode}`;
  const fieldProps = (name: keyof ProductFormValues) => ({
    id: `${prefix}-${name}`,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${prefix}-${name}-error` : undefined,
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
        <div className="space-y-1">
          <CardTitle className="text-base">
            {mode === "create" ? "New product" : "Edit product"}
          </CardTitle>
          <CardDescription>
            {mode === "create"
              ? "Listings go live in the catalog as soon as they are saved."
              : "Changes apply to the catalog immediately."}
          </CardDescription>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onCancel} aria-label="Close form">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4 md:grid-cols-6">
          <div className="space-y-1.5 md:col-span-4">
            <Label htmlFor={`${prefix}-title`}>Title</Label>
            <Input {...fieldProps("title")} {...register("title")} placeholder="Walnut desk organizer" />
            <FieldError id={`${prefix}-title-error`} message={errors.title?.message} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor={`${prefix}-category`}>Category</Label>
            <Input {...fieldProps("category")} {...register("category")} placeholder="Home Office" />
            <FieldError id={`${prefix}-category-error`} message={errors.category?.message} />
          </div>

          <div className="space-y-1.5 md:col-span-6">
            <Label htmlFor={`${prefix}-description`}>Description</Label>
            <textarea
              {...fieldProps("description")}
              {...register("description")}
              className={textareaClass}
              placeholder="Materials, dimensions and what's in the box."
            />
            <FieldError id={`${prefix}-description-error`} message={errors.description?.message} />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor={`${prefix}-price`}>Price (USD)</Label>
            <Input
              {...fieldProps("price")}
              {...register("price", { valueAsNumber: true })}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              className="font-mono tabular-nums"
            />
            <FieldError id={`${prefix}-price-error`} message={errors.price?.message} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor={`${prefix}-stock`}>Stock</Label>
            <Input
              {...fieldProps("stock")}
              {...register("stock", { valueAsNumber: true })}
              type="number"
              inputMode="numeric"
              step="1"
              min="0"
              className="font-mono tabular-nums"
            />
            <FieldError id={`${prefix}-stock-error`} message={errors.stock?.message} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor={`${prefix}-rating`}>Rating (0–5)</Label>
            <Input
              {...fieldProps("rating")}
              {...register("rating", { valueAsNumber: true })}
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              max="5"
              className="font-mono tabular-nums"
            />
            <FieldError id={`${prefix}-rating-error`} message={errors.rating?.message} />
          </div>

          <div className="space-y-1.5 md:col-span-6">
            <Label htmlFor={`${prefix}-imageUrl`}>Image URL</Label>
            <Input
              {...fieldProps("imageUrl")}
              {...register("imageUrl")}
              type="url"
              placeholder="https://images.unsplash.com/…"
            />
            <p className="text-xs text-[var(--ink-secondary)]">
              {mode === "create"
                ? "Optional. A placeholder image is used if left blank."
                : "Leave blank to keep the current image."}
            </p>
            <FieldError id={`${prefix}-imageUrl-error`} message={errors.imageUrl?.message} />
          </div>

          {serverError && (
            <p
              role="alert"
              className={cn(
                "md:col-span-6 rounded-md border border-[var(--accent-danger)] bg-[var(--accent-danger-soft)] px-3 py-2 text-sm text-[var(--accent-danger)]"
              )}
            >
              {serverError}
            </p>
          )}

          <div className="flex justify-end gap-2 md:col-span-6">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {mode === "create" ? "Create product" : "Save changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
