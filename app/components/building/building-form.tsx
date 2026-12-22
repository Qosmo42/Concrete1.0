// app/components/building/building-form.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/app/components/ui/button";
import { CitySelect } from "@/app/components/building/city-select";
import { CityOut } from "@/app/lib/location";
import {
  BuildingCreateIn,
  BuildingDetailOut,
  BuildingUpdateIn,
} from "@/app/types/building.type";
import { LatLng, MapPicker } from "../map/MapPicker";

const inputClass =
  "w-full rounded-md border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 outline-none transition-colors placeholder:text-ink-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50";

type Props = {
  mode: "create" | "edit";
  initial?: BuildingDetailOut;
  cities: CityOut[]; // ← از صفحه‌ی سرور پاس داده می‌شه
};

export function BuildingForm({ mode, initial, cities }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: initial?.name ?? "",
    city_id: initial?.city_id?.toString() ?? "",
    address: initial?.address ?? "",
    postal_code: initial?.postal_code ?? "",
    latitude: initial?.latitude ?? "",
    longitude: initial?.longitude ?? "",
    total_floors: initial?.total_floors?.toString() ?? "1",
    total_units: initial?.total_units?.toString() ?? "1",
    rules_text: initial?.rules_text ?? "",
  });

  const location: LatLng | null =
    form.latitude && form.longitude
      ? {
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        }
      : null;

  function handleLocationChange(coords: LatLng) {
    setForm((f) => ({
      ...f,
      latitude: String(coords.latitude),
      longitude: String(coords.longitude),
    }));
  }

  const set = (key: keyof typeof form, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function onSubmit(e: React.SubmitEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!form.latitude || !form.longitude) {
      setError("لطفاً موقعیت ساختمان را روی نقشه انتخاب کنید");
      setLoading(false);
      return;
    }

    try {
      const payload: BuildingCreateIn = {
        name: form.name.trim(),
        city_id: Number(form.city_id),
        address: form.address.trim(),
        postal_code: form.postal_code.trim() || null,
        latitude: form.latitude.trim() || null,
        longitude: form.longitude.trim() || null,
        total_floors: Number(form.total_floors),
        total_units: Number(form.total_units),
        rules_text: form.rules_text.trim() || null,
      };
      console.log(payload);

      let res: Response;
      if (mode === "create") {
        res = await fetch("/api/v1/building/owner-create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const updatePayload: BuildingUpdateIn = payload;
        res = await fetch(`/api/v1/building/owner-create/${initial!.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatePayload),
        });
      }

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          data?.detail || data?.message || data?.error || "خطا در ذخیره‌سازی",
        );
        return;
      }

      router.push("/dashboard/buildings");
      router.refresh();
    } catch (e) {
      console.error(e);
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="نام ساختمان *">
          <input
            required
            maxLength={150}
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            className={inputClass}
            placeholder="مثلاً برج آرامش"
            disabled={initial?.is_accept === true}
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ نام ساختمان قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="شهر *">
          <CitySelect
            cities={cities}
            value={form.city_id}
            onChange={(v) => set("city_id", v)}
            inputClass={inputClass}
            disabled={initial?.is_accept === true}
            title={
              initial?.is_accept
                ? "ساختمان تأیید شده است و شهر قابل ویرایش نیست"
                : undefined
            }
            required
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ شهر قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="کد پستی">
          <input
            maxLength={20}
            value={form.postal_code}
            disabled={initial?.is_accept === true}
            onChange={(e) => set("postal_code", e.target.value)}
            className={inputClass}
            placeholder="۱۰ رقم"
            title={
              initial?.is_accept
                ? "ساختمان تأیید شده است و کد پستی قابل ویرایش نیست"
                : undefined
            }
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ کد پستی قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="آدرس *" className="sm:col-span-2">
          <input
            required
            maxLength={255}
            value={form.address}
            onChange={(e) => set("address", e.target.value)}
            className={inputClass}
            placeholder="خیابان، پلاک، واحد"
            disabled={initial?.is_accept === true}
            title={
              initial?.is_accept
                ? "ساختمان تایید شده و ادرس قابل ویرایش نیست"
                : undefined
            }
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ آدرس قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="موقعیت ساختمان روی نقشه" className="sm:col-span-2">
          <MapPicker
            value={location}
            onChange={handleLocationChange}
            disabled={initial?.is_accept === true}
          />

          <div className="flex items-center justify-between mt-2 text-xs text-ink-500">
            <div className="flex items-center gap-4">
              <span>عرض: {form.latitude || "—"}</span>
              <span>طول: {form.longitude || "—"}</span>
            </div>
            {location && initial?.is_accept !== true && (
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({ ...f, latitude: "", longitude: "" }))
                }
                className="text-red-600 hover:underline"
              >
                پاک کردن موقعیت
              </button>
            )}
          </div>

          {initial?.is_accept ? (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ موقعیت روی نقشه قابل ویرایش نیست.
            </span>
          ) : (
            <p className="text-[11px] text-ink-400 mt-1">
              روی نقشه کلیک کنید تا موقعیت ساختمان انتخاب شود.
            </p>
          )}
        </Field>

        {/* <Field label="عرض جغرافیایی">
          <input
            value={form.latitude}
            onChange={(e) => set("latitude", e.target.value)}
            className={inputClass}
            placeholder="35.6892"
          />
        </Field>

        <Field label="طول جغرافیایی">
          <input
            value={form.longitude}
            onChange={(e) => set("longitude", e.target.value)}
            className={inputClass}
            placeholder="51.3890"
          />
        </Field> */}

        <Field label="تعداد طبقات *">
          <input
            required
            type="number"
            min={1}
            value={form.total_floors}
            onChange={(e) => set("total_floors", e.target.value)}
            className={inputClass}
            disabled={initial?.is_accept === true}
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ تعداد طبقات قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="تعداد واحدها *">
          <input
            required
            type="number"
            min={1}
            value={form.total_units}
            onChange={(e) => set("total_units", e.target.value)}
            className={inputClass}
            disabled={initial?.is_accept === true}
          />
          {initial?.is_accept && (
            <span className="block text-[11px] text-ink-400 mt-1">
              ساختمان تأیید شده است؛ تعداد واخدها قابل ویرایش نیست.
            </span>
          )}
        </Field>

        <Field label="قوانین ساختمان" className="sm:col-span-2">
          <textarea
            rows={4}
            value={form.rules_text}
            onChange={(e) => set("rules_text", e.target.value)}
            className={`${inputClass} min-h-24`}
            placeholder="قوانین و مقررات ساختمان..."
          />
        </Field>
      </div>

      <div className="flex items-center gap-3 justify-end">
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={() => router.back()}
          disabled={loading}
        >
          انصراف
        </Button>
        <Button type="submit" variant="accent" size="md" disabled={loading}>
          {loading
            ? "در حال ذخیره..."
            : mode === "create"
              ? "ایجاد ساختمان"
              : "ذخیره تغییرات"}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="block text-xs font-medium text-ink-600 mb-1.5">
        {label}
      </span>
      {children}
    </label>
  );
}
