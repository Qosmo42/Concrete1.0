import React from "react";
import { CAMPUS_LOCATIONS } from "@/lib/catalog";
import { safeLoadStudioData } from "@/lib/demo-store";
import { orchestrateGoalDiscovery } from "@/lib/mcp-client";
import { getOrCreateOAuthSession } from "@/lib/oauth";
import { OAuthStatusDTO } from "@/lib/types";
import CareDropStudio from "@/components/CareDropStudio";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ oauth?: string; reason?: string; view?: string }>;
}) {
  const params = await searchParams;
  const [{ drops: initialDrops, student: initialStudent, parent: initialParent }, session] =
    await Promise.all([safeLoadStudioData(), getOrCreateOAuthSession()]);

  const isConnected = Boolean(session.accessToken);
  const initialOAuth: OAuthStatusDTO = {
    connected: isConnected,
    isExpired: session.expiresAt ? session.expiresAt.getTime() < Date.now() : false,
    clientId: session.clientId,
    selectedAddressId: session.selectedAddressId || CAMPUS_LOCATIONS[0].addressId,
    selectedAddressLabel: session.selectedAddressLabel || CAMPUS_LOCATIONS[0].label,
    mode: isConnected ? "LIVE_MCP" : "SANDBOX_FALLBACK",
  };

  const builderDrop =
    initialDrops.find((d) => d.id === "cd-exam-8250") || initialDrops[0];
  const initialDiscovery = await orchestrateGoalDiscovery(
    builderDrop?.goalType || "exam_fuel",
    initialOAuth.selectedAddressId
  );

  const oauthBanner = params.oauth
    ? { status: params.oauth, reason: params.reason }
    : null;

  return (
    <CareDropStudio
      initialDrops={initialDrops}
      initialStudent={initialStudent}
      initialParent={initialParent}
      initialOAuth={initialOAuth}
      initialTraces={initialDiscovery.traces}
      initialAuthMode={params.view === "login" ? "login" : "dashboard"}
      oauthBanner={oauthBanner}
    />
  );
}
