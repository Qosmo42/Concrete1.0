import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  canLaunchDigitalAvatar,
  compactProjectLabel,
  digitalAvatarLaunchLabel,
} from "../domain/digitalAvatar";
import {
  parseAuthorizationProfilePage,
  safeD13Error,
  type AuthorizationProfile,
} from "../domain/d13";
import { activeAuthorizationProfiles } from "../domain/governance";
import type { StartupStatus } from "../domain/runtime";
import { useDigitalAvatarLauncher } from "../hooks/useDigitalAvatarLauncher";

type Props = {
  initialAuthorizationProfileId?: string;
  initialProjectId?: string;
};

export function DigitalAvatarLauncher({
  initialAuthorizationProfileId = "",
  initialProjectId = "",
}: Props) {
  const [profiles, setProfiles] = useState<AuthorizationProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [authorizationProfileId, setAuthorizationProfileId] = useState(
    initialAuthorizationProfileId,
  );
  const [loadError, setLoadError] = useState("");
  const [runtime, setRuntime] = useState<StartupStatus | null>(null);
  const launcher = useDigitalAvatarLauncher();

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const page = parseAuthorizationProfilePage(
        await invoke<unknown>("list_project_authorization_profiles", {
          cursor: undefined,
          includeInactive: false,
          limit: 100,
          projectId: undefined,
        }),
      );
      setProfiles(activeAuthorizationProfiles(page.items));
      setLoadError("");
    } catch (reason) {
      setProfiles([]);
      setLoadError(safeD13Error(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  useEffect(() => {
    void invoke<StartupStatus>("get_startup_status")
      .then(setRuntime)
      .catch(() => setRuntime(null));
  }, []);

  useEffect(() => {
    if (initialProjectId) setProjectId(initialProjectId);
  }, [initialProjectId]);

  useEffect(() => {
    if (initialAuthorizationProfileId) {
      setAuthorizationProfileId(initialAuthorizationProfileId);
    }
  }, [initialAuthorizationProfileId]);

  const projects = useMemo(
    () => [...new Set(profiles.map((profile) => profile.project_id))],
    [profiles],
  );
  const projectProfiles = useMemo(
    () => profiles.filter((profile) => profile.project_id === projectId),
    [profiles, projectId],
  );
  const canStart = canLaunchDigitalAvatar(
    projectId,
    authorizationProfileId,
    launcher.state,
  ) && runtime?.business_allowed === true;
  const avatarActive =
    launcher.state !== "idle" &&
    launcher.state !== "error" &&
    launcher.state !== "stopping";

  function selectProject(value: string) {
    setProjectId(value);
    setAuthorizationProfileId((current) =>
      profiles.some((profile) => profile.project_id === value && profile.id === current)
        ? current
        : "",
    );
  }

  return (
    <section className="digital-avatar-launcher" aria-labelledby="digital-avatar-heading">
      <div className="digital-avatar-heading">
        <div>
          <div className="eyebrow">OpenAvatarChat</div>
          <h2 id="digital-avatar-heading">3D 数字人</h2>
        </div>
        <p role="status">{digitalAvatarLaunchLabel(launcher.state)}</p>
      </div>
      {runtime?.mode === "dev_local" && (
        <p className="dev-mode-badge">本地开发模式：未模拟 USB 授权。</p>
      )}
      {runtime && !runtime.business_allowed && (
        <p className="error-banner" role="alert">{runtime.message}</p>
      )}
      <p className="form-hint">
        选择项目和有效授权卡后，客户端会申请一次性凭证并在本机启动数字人。凭证不会写入 URL、本地存储或命令行。
      </p>
      <div className="digital-avatar-controls">
        <label>
          项目
          <select
            value={projectId}
            disabled={loading || avatarActive}
            onChange={(event) => selectProject(event.target.value)}
          >
            <option value="">请选择项目</option>
            {projects.map((id) => (
              <option key={id} value={id}>
                {compactProjectLabel(id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          授权卡
          <select
            value={authorizationProfileId}
            disabled={!projectId || loading || avatarActive}
            onChange={(event) => setAuthorizationProfileId(event.target.value)}
          >
            <option value="">请选择有效授权卡</option>
            {projectProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} · 上限 {profile.classification_max}
              </option>
            ))}
          </select>
        </label>
        <div className="digital-avatar-actions">
          <button
            className="primary-button"
            type="button"
            disabled={!canStart}
            onClick={() => void launcher.start(projectId, authorizationProfileId)}
          >
            启动 OpenAvatarChat
          </button>
          <button
            type="button"
            disabled={!avatarActive}
            onClick={() => void launcher.end()}
          >
            结束数字人会话
          </button>
          <button type="button" disabled={loading} onClick={() => void loadProfiles()}>
            刷新授权卡
          </button>
        </div>
      </div>
      {(loadError || launcher.error) && (
        <div className="error-banner" role="alert">
          {loadError || launcher.error}
        </div>
      )}
    </section>
  );
}
