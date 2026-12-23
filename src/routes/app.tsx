import { createFileRoute, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/mansa/context/AuthContext";
import {
  consumeAppNavigationIntent,
  consumeOpenStudioIntent,
  consumePendingOpenStudioIntent,
  isPendingSasPayReturnForUser,
} from "@/mansa/utils/navigationState";
import App from "@/mansa/App";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Mon espace — afhub" },
      { name: "description", content: "Votre espace personnel et vos entreprises sur afhub." },
      { property: "og:title", content: "Mon espace — afhub" },
      {
        property: "og:description",
        content: "Votre espace personnel et vos entreprises sur afhub.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AppRoute,
});

function AppRoute() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const locationState = useRouterState({
    select: (state) => state.location.state as { openStudio?: boolean },
  });
  const [openStudioOnMount, setOpenStudioOnMount] = useState(false);
  const [entryAccepted, setEntryAccepted] = useState(false);
  const entryCheckStarted = useRef(false);

  useEffect(() => {
    if (loading || !user || entryCheckStarted.current) return;
    entryCheckStarted.current = true;
    const pendingPayment =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("mansa_pending_saspay_payment")
        : null;
    const isPaymentReturn = isPendingSasPayReturnForUser(pendingPayment, user.uid);
    if (!consumeAppNavigationIntent() && !isPaymentReturn) {
      consumePendingOpenStudioIntent();
      void navigate({ to: "/", replace: true });
      return;
    }
    setEntryAccepted(true);
    if (isPaymentReturn || !locationState?.openStudio) {
      consumePendingOpenStudioIntent();
      return;
    }
    if (!consumePendingOpenStudioIntent()) {
      void navigate({ to: "/", replace: true });
      return;
    }
    setOpenStudioOnMount(true);
    void navigate({
      to: "/app",
      replace: true,
      state: (previous) => consumeOpenStudioIntent(previous),
    });
  }, [loading, locationState?.openStudio, navigate, user]);

  useEffect(() => {
    if (!loading && !user)
      void navigate({ to: "/login", search: { mode: "login" }, replace: true });
  }, [loading, user, navigate]);

  if (!user) return null;
  return <App openStudioOnMount={openStudioOnMount} />;
}
