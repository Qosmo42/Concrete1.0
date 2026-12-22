import { describe, expect, it } from "vitest";
import {
  canLaunchDigitalAvatar,
  digitalAvatarLaunchLabel,
  safeDigitalAvatarLaunchError,
} from "./digitalAvatar";

const projectId = "11111111-1111-4111-8111-111111111111";
const profileId = "22222222-2222-4222-8222-222222222222";

describe("digital avatar launch contract", () => {
  it("requires both a project and an authorization card and blocks duplicate starts", () => {
    expect(canLaunchDigitalAvatar("", profileId, "idle")).toBe(false);
    expect(canLaunchDigitalAvatar(projectId, "", "idle")).toBe(false);
    expect(canLaunchDigitalAvatar(projectId, profileId, "starting")).toBe(false);
    expect(canLaunchDigitalAvatar(projectId, profileId, "connected")).toBe(false);
    expect(canLaunchDigitalAvatar(projectId, profileId, "authorizationExpired")).toBe(true);
    expect(canLaunchDigitalAvatar(projectId, profileId, "usbRemoved")).toBe(false);
    expect(canLaunchDigitalAvatar(projectId, profileId, "disconnected")).toBe(true);
    expect(canLaunchDigitalAvatar(projectId, profileId, "idle")).toBe(true);
  });

  it("keeps transport details and credentials out of launch errors", () => {
    const message = safeDigitalAvatarLaunchError(
      "OPENAVATAR_GATEWAY_UNAVAILABLE|true|503|http://127.0.0.1:8282/?token=private",
    );
    expect(message).not.toContain("127.0.0.1");
    expect(message).not.toContain("private");

    const webuiMessage = safeDigitalAvatarLaunchError(
      "OPENAVATAR_WEBUI_UNAVAILABLE|true|503|http://127.0.0.1:5173/?token=private",
    );
    expect(webuiMessage).not.toContain("127.0.0.1");
    expect(webuiMessage).not.toContain("private");
  });

  it("shows controlled token-refresh and inactive-card states without exposing a token", () => {
    expect(digitalAvatarLaunchLabel("authorizationExpiring")).toContain("受控刷新");
    expect(digitalAvatarLaunchLabel("authorizationRefreshing")).toContain("暂时不能提问");
    expect(digitalAvatarLaunchLabel("authorizationProfileInactive")).toContain("授权卡已停用");
    expect(safeDigitalAvatarLaunchError("DIGITAL_AVATAR_TOKEN_EXPIRED|false|401|secret"))
      .toBe("数字人授权已过期，请重新授权。");
  });
});
