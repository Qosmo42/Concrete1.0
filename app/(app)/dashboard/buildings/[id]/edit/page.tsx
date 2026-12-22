// app/(app)/dashboard/buildings/[id]/edit/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { buildingApi } from "@/app/lib/building";
import { getCities } from "@/app/lib/location";
import { BuildingForm } from "@/app/components/building/building-form";

export default async function EditBuildingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) redirect("/login");

  const { id } = await params;

  let building;
  let cities;
  try {
    [building, cities] = await Promise.all([
      buildingApi.detail(token, Number(id)),
      getCities(token),
    ]);
  } catch {
    redirect("/dashboard/buildings");
  }

  return (
    <div className="space-y-6">
      <Link
        href={`/dashboard/buildings/${building.id}`}
        className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900"
      >
        <ArrowRight className="size-4" />
        بازگشت به جزئیات
      </Link>

      <div className="bg-surface rounded-lg border border-ink-200 shadow-sm p-6">
        <h1 className="text-lg font-extrabold text-ink-900 mb-5">
          ویرایش «{building.name}»
        </h1>
        <BuildingForm mode="edit" initial={building} cities={cities} />
      </div>
    </div>
  );
}