import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  safeDigitalAvatarLaunchError,
  type DigitalAvatarLaunchState,
} from "../domain/digitalAvatar";

type NativeAvatarStatus = {
  status:
    | "idle"
    | "connecting"
    | "connected"
    | "disconnected"
    | "expiring"
    | "refreshing"
    | "authorization_expired"
    | "authorization_profile_inactive"
    | "usb_removed";
};

function stateFromNative(status: NativeAvatarStatus["status"]): DigitalAvatarLaunchState {
  const states: Record<NativeAvatarStatus["status"], DigitalAvatarLaunchState> = {
    idle: "idle",
    connecting: "connecting",
    connected: "connected",
    disconnected: "disconnected",
    expiring: "authorizationExpiring",
    refreshing: "authorizationRefreshing",
    authorization_expired: "authorizationExpired",
    authorization_profile_inactive: "authorizationProfileInactive",
    usb_removed: "usbRemoved",
  };
  return states[status];
}

function isActiveStatus(status: NativeAvatarStatus["status"]): boolean {
  return status === "connecting" || status === "connected";
}

export function useDigitalAvatarLauncher() {
  const [state, setState] = useState<DigitalAvatarLaunchState>("idle");
  const [error, setError] = useState("");
  const active = useRef(false);
  const authorizationRefreshInFlight = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const status = await invoke<NativeAvatarStatus>("get_digital_avatar_status");
      active.current = isActiveStatus(status.status);
      if (status.status === "connected") authorizationRefreshInFlight.current = false;
      if (
        status.status === "authorization_expired" ||
        status.status === "authorization_profile_inactive" ||
        status.status === "usb_removed"
      ) {
        authorizationRefreshInFlight.current = false;
      }
      setState(stateFromNative(status.status));
    } catch {
      active.current = false;
      setState("disconnected");
      setError("无法读取 OpenAvatarChat 连接状态，请重新连接或结束会话。");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (
      state === "idle" ||
      state === "error" ||
      state === "stopping" ||
      state === "disconnected" ||
      state === "authorizationExpired" ||
      state === "usbRemoved"
    )
      return undefined;
    const timer = window.setInterval(() => void refresh(), 2_000);
    return () => window.clearInterval(timer);
  }, [refresh, state]);

  useEffect(() => {
    if (state !== "authorizationExpiring" || authorizationRefreshInFlight.current) {
      return;
    }
    authorizationRefreshInFlight.current = true;
    setState("authorizationRefreshing");
    void invoke<NativeAvatarStatus>("refresh_digital_avatar")
      .then((result) => {
        active.current = isActiveStatus(result.status);
        // The native command has only dispatched an in-memory WebView
        // refresh. A subsequent gateway status, not a timer, decides whether
        // the session resumes or becomes terminal.
        setState("authorizationRefreshing");
      })
      .catch((reason) => {
        authorizationRefreshInFlight.current = false;
        active.current = false;
        setState("authorizationExpired");
        setError(safeDigitalAvatarLaunchError(reason));
      });
  }, [state]);

  useEffect(() => {
    const endOnClose = () => {
      if (active.current) void invoke("end_digital_avatar");
    };
    window.addEventListener("beforeunload", endOnClose);
    return () => {
      window.removeEventListener("beforeunload", endOnClose);
    };
  }, []);

  const start = useCallback(
    async (projectId: string, authorizationProfileId: string) => {
      if (
        active.current ||
        !["idle", "error", "disconnected", "authorizationExpired"].includes(state)
      )
        return false;
      setState("starting");
      setError("");
      try {
        const result = await invoke<NativeAvatarStatus>("start_digital_avatar", {
          projectId,
          authorizationProfileId,
        });
        active.current = isActiveStatus(result.status);
        if (!active.current) {
          setState("error");
          setError("OpenAvatarChat 未报告可运行状态，请重新启动。");
          return false;
        }
        setState(stateFromNative(result.status));
        return true;
      } catch (reason) {
        active.current = false;
        setState("error");
        setError(safeDigitalAvatarLaunchError(reason));
        return false;
      }
    },
    [state],
  );

  const end = useCallback(async () => {
    // A broken gateway status does not imply that the child WebView has gone
    // away.  Keep the explicit end operation available for every nonterminal
    // state so the native side can close the window and revoke its runtime.
    if (state === "idle" || state === "stopping") return false;
    setState("stopping");
    try {
      await invoke("end_digital_avatar");
      active.current = false;
      setError("");
      setState("idle");
      return true;
    } catch (reason) {
      setState("error");
      setError(safeDigitalAvatarLaunchError(reason));
      return false;
    }
  }, [state]);

  return { end, error, refresh, start, state };
}
