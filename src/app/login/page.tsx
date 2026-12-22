import React from "react";
import { CAMPUS_LOCATIONS } from "@/lib/catalog";
import { safeLoadStudioData } from "@/lib/demo-store";
import { orchestrateGoalDiscovery } from "@/lib/mcp-client";
import { getOrCreateOAuthSession } from "@/lib/oauth";
import { OAuthStatusDTO, ParentUserDTO, StudentUserDTO } from "@/lib/types";
import CareDropStudio from "@/components/CareDropStudio";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const [{ drops: initialDrops, student: dbStudent, parent: dbParent }, session] =
    await Promise.all([safeLoadStudioData(), getOrCreateOAuthSession()]);

  const builderDrop =
    initialDrops.find((d) => d.id === "cd-exam-8250") || initialDrops[0];

  const initialStudent: StudentUserDTO = {
    ...dbStudent,
    isStudentVerified: false,
  };

  const initialParent: ParentUserDTO = {
    ...dbParent,
    isPhoneVerified: false,
    linkedStudentId: null,
    linkedStudent: null,
  };

  const isConnected = Boolean(session.accessToken);
  const initialOAuth: OAuthStatusDTO = {
    connected: isConnected,
    isExpired: session.expiresAt ? session.expiresAt.getTime() < Date.now() : false,
    clientId: session.clientId,
    selectedAddressId: session.selectedAddressId || CAMPUS_LOCATIONS[0].addressId,
    selectedAddressLabel: session.selectedAddressLabel || CAMPUS_LOCATIONS[0].label,
    mode: isConnected ? "LIVE_MCP" : "SANDBOX_FALLBACK",
  };

  const initialDiscovery = await orchestrateGoalDiscovery(
    builderDrop.goalType,
    initialOAuth.selectedAddressId
  );

  return (
    <CareDropStudio
      initialDrops={initialDrops}
      initialStudent={initialStudent}
      initialParent={initialParent}
      initialOAuth={initialOAuth}
      initialTraces={initialDiscovery.traces}
      initialAuthMode="login"
    />
  );
}
