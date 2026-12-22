// app/(app)/dashboard/buildings/[id]/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  MapPin,
  Layers,
  Home,
  Pencil,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { buildingApi } from "@/app/lib/building";
import { Button } from "@/app/components/ui/button";
import { DeleteBuildingButton } from "@/app/components/building/delete-building-button";
import { getCityById } from "@/app/lib/location";
import { VerifyBuildingButton } from "@/app/components/building/verify-building-button";

export default async function BuildingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) redirect("/login");

  const { id } = await params;
  const buildingId = Number(id);

  let building;
  try {
    building = await buildingApi.detail(token, buildingId);
  } catch (e) {
    console.error(e);
    redirect("/dashboard/buildings");
  }

  const city = await getCityById(token, building.city_id);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/dashboard/buildings"
          className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900"
        >
          <ArrowRight className="size-4" />
          بازگشت به لیست
        </Link>

        <div className="flex items-center gap-2">
          {!building.is_accept && <VerifyBuildingButton id={building.id} />}

          {/* edit button */}
          <Link href={`/dashboard/buildings/${building.id}/edit`}>
            <Button variant="ghost" size="sm">
              <Pencil className="size-4" />
              ویرایش
            </Button>
          </Link>
          <DeleteBuildingButton id={building.id} name={building.name} />
        </div>
      </div>

      <div className="bg-surface rounded-lg border border-ink-200 shadow-sm p-6">
        <div className="flex items-start gap-4">
          <div className="size-14 rounded-lg bg-brand-50 text-brand-700 grid place-items-center shrink-0">
            <Building2 className="size-7" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold text-ink-900">
              {building.name}
            </h1>
            <p className="text-sm text-ink-500 mt-1 flex items-center gap-1">
              <MapPin className="size-4 shrink-0" />
              {building.address}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-ink-100">
          <Info
            label="تعداد طبقات"
            value={`${building.total_floors}`}
            icon={Layers}
          />
          <Info
            label="تعداد واحدها"
            value={`${building.total_units}`}
            icon={Home}
          />
          <Info label="کد پستی" value={building.postal_code || "—"} />
          <Info label="شهر" value={`${city?.name}`} />
          <Info
            label="وضعیت تأیید"
            value={building.is_accept ? "تأیید شده" : "تأیید نشده"}
            icon={building.is_accept ? CheckCircle2 : XCircle}
            valueClassName={
              building.is_accept ? "text-brand-700" : "text-red-600"
            }
          />
        </div>

        {building.rules_text && (
          <div className="mt-6 pt-6 border-t border-ink-100">
            <h3 className="text-sm font-bold text-ink-900 mb-2">
              قوانین ساختمان
            </h3>
            <p className="text-sm text-ink-600 whitespace-pre-line leading-relaxed">
              {building.rules_text}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function Info({
  label,
  value,
  icon: Icon,
  valueClassName,
}: {
  label: string;
  value: string;
  icon?: React.ComponentType<{ className?: string }>;
  valueClassName?: string;
}) {
  return (
    <div>
      <p className="text-xs text-ink-500 flex items-center gap-1">
        {Icon && <Icon className="size-3" />}
        {label}
      </p>
      <p
        className={`text-sm font-bold mt-1 ${valueClassName ?? "text-ink-900"}`}
      >
        {value}
      </p>
    </div>
  );
}
