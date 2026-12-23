
import { Suspense, type ReactNode } from "react";

import DashboardSidebar from "@/components/DashboardSidebar";
import { requireRole } from "@/lib/auth";

async function ProtectedAccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireRole("BUYER");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 md:flex-row">
      <DashboardSidebar role="buyer" />

      <main className="min-w-0 flex-1 p-6 md:p-10">
        {children}
      </main>
    </div>
  );
}

export default function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<div role="status" className="p-8">Verifying access...</div>}>
      <ProtectedAccountLayout>
        {children}
      </ProtectedAccountLayout>
    </Suspense>
  );
}
