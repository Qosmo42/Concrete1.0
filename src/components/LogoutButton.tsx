
"use client";

import { useFormStatus } from "react-dom";
import { LogOut, LoaderCircle } from "lucide-react";

import { logoutAction } from "@/actions/auth";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60"
    >
      {pending ? (
        <LoaderCircle
          size={18}
          className="animate-spin"
        />
      ) : (
        <LogOut size={18} />
      )}

      {pending ? "Signing out..." : "Sign out"}
    </button>
  );
}

export default function LogoutButton() {
  return (
    <form action={logoutAction}>
      <SubmitButton />
    </form>
  );
}
