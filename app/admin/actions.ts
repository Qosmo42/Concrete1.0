"use server";

import { endSession, startSession } from "@/lib/auth";

export async function login(_previousError: string | null, form: FormData) {
  return startSession(String(form.get("password") ?? ""));
}

export async function logout() {
  await endSession();
}
