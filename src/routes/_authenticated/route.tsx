import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { resolveRadioOwner } from "@/lib/radio-access";
import { RadioShell } from "@/components/radio-shell";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const owner = await resolveRadioOwner();
    if (!owner) throw redirect({ to: "/auth", search: location.pathname === "/link-device" ? { redirect: "/link-device" } : {} });
    return { owner };
  },
  component: () => <RadioShell><Outlet /></RadioShell>,
});