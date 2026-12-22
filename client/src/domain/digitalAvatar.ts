export type DigitalAvatarLaunchState =
  | "idle"
  | "starting"
  | "connecting"
  | "connected"
  | "stopping"
  | "disconnected"
  | "authorizationExpiring"
  | "authorizationRefreshing"
  | "authorizationExpired"
  | "authorizationProfileInactive"
  | "usbRemoved"
  | "error";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function canLaunchDigitalAvatar(
  projectId: string,
  authorizationProfileId: string,
  state: DigitalAvatarLaunchState,
): boolean {
  return (
    (state === "idle" ||
      state === "error" ||
      state === "disconnected" ||
      state === "authorizationExpired") &&
    uuidPattern.test(projectId.trim()) &&
    uuidPattern.test(authorizationProfileId.trim())
  );
}

export function digitalAvatarLaunchLabel(state: DigitalAvatarLaunchState): string {
  return {
    idle: "尚未启动",
    starting: "正在申请一次性数字人凭证",
    connecting: "已启动，正在连接 OpenAvatarChat",
    connected: "OpenAvatarChat 已连接，等待数字人会话",
    stopping: "正在结束数字人会话",
    disconnected: "OpenAvatarChat 连接已断开",
    authorizationExpiring: "数字人授权即将到期，正在准备受控刷新",
    authorizationRefreshing: "正在刷新数字人授权，暂时不能提问",
    authorizationExpired: "数字人授权已失效",
    authorizationProfileInactive: "所选授权卡已停用",
    usbRemoved: "授权 USB 已拔出",
    error: "数字人启动失败",
  }[state];
}

/** Do not render native transport messages: they can contain endpoint details. */
export function safeDigitalAvatarLaunchError(reason: unknown): string {
  const code = String(reason).split("|", 1)[0];
  const messages: Record<string, string> = {
    DIGITAL_AVATAR_AUTHORIZATION_FAILED: "一次性数字人凭证已失效，请重新启动。",
    DIGITAL_AVATAR_GRANT_INVALID: "一次性数字人凭证无效或已过期，请重新启动。",
    DIGITAL_AVATAR_TOKEN_EXPIRED: "数字人授权已过期，请重新授权。",
    OPENAVATAR_GATEWAY_INVALID: "OpenAvatarChat 本机地址无效。",
    OPENAVATAR_GATEWAY_UNAVAILABLE: "无法连接 OpenAvatarChat 本机服务，请检查服务是否已启动。",
    OPENAVATAR_WEBUI_INVALID: "OpenAvatarChat WebUI 本机地址无效。",
    OPENAVATAR_WEBUI_UNAVAILABLE: "无法连接 OpenAvatarChat WebUI，请检查页面服务是否已启动。",
    OPENAVATAR_LAUNCH_FAILED: "无法启动 OpenAvatarChat，请稍后重试。",
    USB_NOT_FOUND: "授权 USB 已拔出，无法启动数字人。",
    AUTHORIZATION_PROFILE_INACTIVE: "所选授权卡已失效，请重新选择。",
  };
  return messages[code] ?? "数字人启动失败，请检查授权状态和本机服务。";
}

export function compactProjectLabel(projectId: string): string {
  return `项目 ${projectId.slice(0, 8)}`;
}
