
import { Suspense, type ReactNode } from "react";

import DashboardSidebar from "@/components/DashboardSidebar";
import { requireRole } from "@/lib/auth";

async function ProtectedVendorLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireRole("VENDOR");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 md:flex-row">
      <DashboardSidebar role="vendor" />

      <main className="min-w-0 flex-1 p-6 md:p-10">
        {children}
      </main>
    </div>
  );
}

export default function VendorLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<div role="status" className="p-8">Verifying access...</div>}>
      <ProtectedVendorLayout>
        {children}
      </ProtectedVendorLayout>
    </Suspense>
  );
}
