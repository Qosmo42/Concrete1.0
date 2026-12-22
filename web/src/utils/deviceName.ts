import type { SessionUser } from "@/types/api";

interface NavigatorUAData {
  platform?: string;
}

function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "设备";
  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData })
    .userAgentData;
  const platform = (uaData?.platform || navigator.platform || "").toLowerCase();
  const ua = (navigator.userAgent || "").toLowerCase();

  if (ua.includes("ipad") || (platform === "macintel" && navigator.maxTouchPoints > 1)) {
    return "iPad";
  }
  if (ua.includes("iphone")) return "iPhone";
  if (ua.includes("android"))
    return ua.includes("mobile") ? "Android 手机" : "Android 平板";
  if (platform.includes("mac") || ua.includes("macintosh")) return "Mac 电脑";
  if (platform.includes("win") || ua.includes("windows")) return "Windows 电脑";
  if (ua.includes("cros")) return "Chromebook";
  if (platform.includes("linux") || ua.includes("linux")) return "Linux 电脑";
  return "设备";
}

// 生成人类友好的默认接收端名称（如“张三的 Mac 电脑”）
export function buildDefaultReceiverName(
  user: SessionUser | null,
  authEnabled: boolean,
): string {
  const device = detectDeviceLabel();
  const owner = authEnabled ? user?.display_name?.trim() : "";
  if (owner) {
    return `${owner}的 ${device}`;
  }
  return device === "设备" ? "接收端" : device;
}
