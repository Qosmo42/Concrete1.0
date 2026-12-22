// app/(app)/dashboard/buildings/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Plus, Building2 } from "lucide-react";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { buildingApi } from "@/app/lib/building";
import { Button } from "@/app/components/ui/button";
import { BuildingCard } from "@/app/components/building/building-card";

export const metadata = {
  title: "ساختمان‌های من | کوی یار",
};

export default async function BuildingsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) redirect("/login");

  let buildings;
  try {
    buildings = await buildingApi.list(token);
  } catch (e) {
    console.error(e);
    redirect("/login");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-ink-900 flex items-center gap-2">
            <Building2 className="size-5 text-brand-600" />
            ساختمان‌های من
          </h1>
          <p className="text-sm text-ink-500 mt-1">
            ساختمان‌هایی که شما ایجاد کرده‌اید
          </p>
        </div>

        <Link href="/dashboard/buildings/new">
          <Button variant="accent" size="md" className="!text-ink-900 font-bold">
            <Plus className="size-4" />
            ایجاد ساختمان
          </Button>
        </Link>
      </div>

      {buildings.length === 0 ? (
        <div className="bg-surface rounded-lg border border-ink-200 p-10 text-center">
          <Building2 className="size-12 text-ink-300 mx-auto mb-3" />
          <p className="text-sm text-ink-500 mb-4">
            هنوز هیچ ساختمانی ایجاد نکرده‌اید
          </p>
          <Link href="/dashboard/buildings/new">
            <Button variant="accent" size="md">
              <Plus className="size-4" />
              اولین ساختمان را بسازید
            </Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buildings.map((b) => (
            <BuildingCard key={b.id} building={b} />
          ))}
        </div>
      )}
    </div>
  );
}