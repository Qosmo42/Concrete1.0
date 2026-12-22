"use client";

import { useSyncExternalStore } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { snapshotStore } from "@/lib/api";

/** Shown on every page while reads come from the recording instead of the sleeping server. */
export function SnapshotBanner() {
  const at = useSyncExternalStore(snapshotStore.subscribe, snapshotStore.get, snapshotStore.getServer);
  if (!at) return null;
  const when = new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Banner status="info" collapsible={false} title="Showing a recording while the live server wakes"
      description={`The free host sleeps when nobody is watching and takes about a minute to start. Until it answers, this is a real recording of Argus taken ${when}. The page switches to live by itself. Launching attacks and scoring need the live server.`} />
  );
}
