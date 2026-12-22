// app/api/v1/notification/user/route.ts

import { baseUrl } from "@/app/utils/config";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  // check header
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const res = await fetch(`${baseUrl}/notification/notifications`, {
      headers: { Authorization: authHeader },
    });
    if (res.status === 401)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json(await res.json());
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch" }, { status: 500 });
  }
}
