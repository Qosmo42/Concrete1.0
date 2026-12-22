// app/(app)/dashboard/buildings/new/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { getCities } from "@/app/lib/location";
import { BuildingForm } from "@/app/components/building/building-form";

export const metadata = { title: "ایجاد ساختمان | کوی یار" };

export default async function NewBuildingPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) redirect("/login");

  const cities = await getCities(token);

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/buildings"
        className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900"
      >
        <ArrowRight className="size-4" />
        بازگشت به لیست
      </Link>

      <div className="bg-surface rounded-lg border border-ink-200 shadow-sm p-6">
        <h1 className="text-lg font-extrabold text-ink-900 mb-5">
          ایجاد ساختمان جدید
        </h1>
        <BuildingForm mode="create" cities={cities} />
      </div>
    </div>
  );
}
