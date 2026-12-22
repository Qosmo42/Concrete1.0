// app/api/v1/building/verify/[id]/route.ts
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACCESS_COOKIE, baseUrl } from "@/app/utils/config";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const res = await fetch(`${baseUrl}/building/verify_building/${id}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    // پاسخ‌های بک‌اند:
    // 200 → { message: "ok" }
    // 403 → PermissionDenied (قبلاً تأیید شده / مالک نیست)
    // 429 → throttle (5/h)
    const data = await res.json().catch(() => ({}));

    if (res.status === 429) {
      return NextResponse.json(
        { error: "تعداد درخواست‌های شما زیاد است. لطفاً بعداً تلاش کنید." },
        { status: 429 },
      );
    }

    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      { error: "خطا در ارتباط با سرور" },
      { status: 500 },
    );
  }
}
