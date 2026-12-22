// app/components/building/delete-building-button.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";

export function DeleteBuildingButton({
  id,
  name,
}: {
  id: number;
  name: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/building/owner-create/${id}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data?.detail || "خطا در حذف");
        return;
      }
      router.push("/dashboard/buildings");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-red-600 hover:text-red-700 hover:bg-red-50"
      >
        <Trash2 className="size-4" />
        حذف
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="bg-surface rounded-lg border border-ink-200 shadow-xl w-full max-w-md p-6">
            <h3 className="font-bold text-ink-900 mb-2">
              حذف ساختمان «{name}»؟
            </h3>
            <p className="text-sm text-ink-500 mb-5">
              این عملیات قابل بازگشت نیست. آیا مطمئن هستید؟
            </p>

            {error && <p className="text-xs text-red-600 mb-3">{error}</p>}

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={loading}
              >
                انصراف
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDelete}
                disabled={loading}
                className="text-red-600 hover:bg-red-50"
              >
                {loading ? "در حال حذف..." : "بله، حذف کن"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
