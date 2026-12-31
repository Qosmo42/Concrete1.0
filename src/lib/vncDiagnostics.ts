export interface VncCloseInfo {
  code: number;
  label: string;
  shouldRetry: boolean;
  shouldRefreshPassword: boolean;
}

export function decodeOrgoVncCloseCode(code: number): VncCloseInfo {
  switch (code) {
    case 1000:
      return {
        code,
        label: "Desktop connection closed cleanly.",
        shouldRetry: false,
        shouldRefreshPassword: false,
      };
    case 1001:
      return {
        code,
        label: "Orgo display proxy restarted — reconnecting…",
        shouldRetry: true,
        shouldRefreshPassword: false,
      };
    case 4001:
      return {
        code,
        label: "VNC password rotated or expired — refreshing credentials…",
        shouldRetry: true,
        shouldRefreshPassword: true,
      };
    case 4003:
      return {
        code,
        label: "Computer is starting, sleeping, or stopped. Wake or wait for it to finish booting.",
        shouldRetry: true,
        shouldRefreshPassword: true,
      };
    case 4004:
      return {
        code,
        label: "Computer not found in Orgo.",
        shouldRetry: false,
        shouldRefreshPassword: false,
      };
    case 4005:
      return {
        code,
        label: "Computer is locked (account over capacity).",
        shouldRetry: false,
        shouldRefreshPassword: false,
      };
    case 4006:
      return {
        code,
        label: "API key does not have access to this workspace.",
        shouldRetry: false,
        shouldRefreshPassword: false,
      };
    case 4008:
      return {
        code,
        label: "Idle 30-minute VNC timeout — reconnecting display…",
        shouldRetry: true,
        shouldRefreshPassword: false,
      };
    case 4012:
      return {
        code,
        label: "Requested display screen does not exist on this computer.",
        shouldRetry: false,
        shouldRefreshPassword: false,
      };
    case 4500:
    case 4502:
    case 4503:
      return {
        code,
        label: "Computer host is warming up — reconnecting…",
        shouldRetry: true,
        shouldRefreshPassword: true,
      };
    default:
      return {
        code,
        label: `Display disconnected (code ${code}).`,
        shouldRetry: code === 1006,
        shouldRefreshPassword: code === 1006,
      };
  }
}
