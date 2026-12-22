import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  mergeById,
  parseBackupPage,
  parseExportPage,
  parseExportRecord,
  parsePrivacySettings,
  safeD13Error,
  type Backup,
  type ExportRecord,
  type PrivacySettings,
} from "../domain/d13";
import {
  EmptyState,
  ErrorNotice,
  LoadMoreButton,
} from "../components/PageFeedback";
import type { StartupStatus } from "../domain/runtime";
import {
  backupPasswordIsValid,
  l3ExportBlocked,
  mayUseControlledStorage,
} from "../domain/governance";
import { controlledResourceUrl } from "../domain/controlledResource";

type ExportForm = {
  scopeType: "meeting" | "project" | "person" | "knowledge" | "time_range";
  meetings: string;
  projects: string;
  people: string;
  knowledge: string;
  createdFrom: string;
  createdTo: string;
  includeAudio: boolean;
  format: "json" | "markdown" | "csv";
};
const emptyExport: ExportForm = {
  scopeType: "meeting",
  meetings: "",
  projects: "",
  people: "",
  knowledge: "",
  createdFrom: "",
  createdTo: "",
  includeAudio: false,
  format: "json",
};
function split(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function classificationRank(value: string) {
  if (value === "L1") return 1;
  if (value === "L2") return 2;
  if (value === "L3") return 3;
  return 0;
}
export function PrivacyPage() {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [privacyDraft, setPrivacyDraft] = useState<PrivacySettings | null>(null);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [backupCursor, setBackupCursor] = useState<string | null>(null);
  const [exports, setExports] = useState<ExportRecord[]>([]);
  const [exportCursor, setExportCursor] = useState<string | null>(null);
  const [exportForm, setExportForm] = useState<ExportForm>(emptyExport);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [downloadUrls, setDownloadUrls] = useState<Record<string, string>>({});
  const [cleanupPreview, setCleanupPreview] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [backupRestoreTokens, setBackupRestoreTokens] = useState<
    Record<string, string>
  >({});
  const [runtime, setRuntime] = useState<StartupStatus | null>(null);
  const storageAllowed = mayUseControlledStorage(runtime);

  function requireControlledStorage() {
    if (storageAllowed) return true;
    setError("授权存储当前不可用，已阻止备份、恢复和导出操作");
    return false;
  }

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const [privacy, backupPage, exportPage] = await Promise.all([
        invoke("get_privacy_settings").then(parsePrivacySettings),
        invoke("list_encrypted_backups", { cursor: undefined, limit: 20 }).then(
          parseBackupPage,
        ),
        invoke("list_secure_exports", { cursor: undefined, limit: 20 }).then(
          parseExportPage,
        ),
      ]);
      setSettings(privacy);
      setPrivacyDraft(privacy);
      setBackups(backupPage.items);
      setBackupCursor(backupPage.next_cursor);
      setExports(exportPage.items);
      setExportCursor(exportPage.next_cursor);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void invoke<StartupStatus>("get_startup_status")
      .then(setRuntime)
      .catch(() => setRuntime(null));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || !privacyDraft || saving) return;
    const riskyToggle =
      (privacyDraft.third_party_asr_enabled && !settings.third_party_asr_enabled) ||
      (privacyDraft.third_party_model_enabled && !settings.third_party_model_enabled) ||
      (privacyDraft.third_party_tts_enabled && !settings.third_party_tts_enabled) ||
      (privacyDraft.allow_save_voice_answers && !settings.allow_save_voice_answers) ||
      (privacyDraft.l3_export_enabled && !settings.l3_export_enabled);
    const risky =
      riskyToggle ||
      classificationRank(privacyDraft.default_meeting_classification) <
        classificationRank(settings.default_meeting_classification) ||
      classificationRank(privacyDraft.default_person_classification) <
        classificationRank(settings.default_person_classification) ||
      privacyDraft.question_audio_retention_hours > settings.question_audio_retention_hours ||
      privacyDraft.answer_audio_retention_hours > settings.answer_audio_retention_hours;
    const enablingVoiceProcessing =
      (privacyDraft.third_party_tts_enabled && !settings.third_party_tts_enabled) ||
      (privacyDraft.allow_save_voice_answers && !settings.allow_save_voice_answers);
    if (
      risky &&
      !window.confirm(
        enablingVoiceProcessing
          ? "开启后，回答文本将发送给已批准的第三方 TTS，生成的语音回答会保存到受控存储。确认继续吗？"
          : "该设置可能扩大第三方处理或高密级导出范围，确认继续吗？",
      )
    )
      return;
    setSaving(true);
    try {
      const updated = parsePrivacySettings(
        await invoke("update_privacy_settings", {
          payload: {
            expected_version: settings.version,
            confirmed: risky,
            default_meeting_classification: privacyDraft.default_meeting_classification,
            default_person_classification: privacyDraft.default_person_classification,
            allow_third_party_asr: privacyDraft.third_party_asr_enabled,
            allow_third_party_model: privacyDraft.third_party_model_enabled,
            allow_third_party_tts: privacyDraft.third_party_tts_enabled,
            allow_save_voice_answers: privacyDraft.allow_save_voice_answers,
            question_audio_retention_hours: privacyDraft.question_audio_retention_hours,
            answer_audio_retention_hours: privacyDraft.answer_audio_retention_hours,
            auto_cleanup_policy: {
              ...settings.auto_cleanup_policy,
              enabled: privacyDraft.auto_cleanup_enabled,
            },
            allow_export_l3: privacyDraft.l3_export_enabled,
          },
        }),
      );
      if (
        updated.third_party_asr_enabled !== privacyDraft.third_party_asr_enabled ||
        updated.third_party_model_enabled !== privacyDraft.third_party_model_enabled ||
        updated.third_party_tts_enabled !== privacyDraft.third_party_tts_enabled ||
        updated.allow_save_voice_answers !== privacyDraft.allow_save_voice_answers
      ) {
        throw new Error("隐私设置保存响应与提交值不一致，请刷新后重试。");
      }
      setSettings(updated);
      setPrivacyDraft(updated);
      setError(null);
      setNotice("隐私设置已保存，并已重新读取服务端新版本。");
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function createBackup() {
    if (saving || !requireControlledStorage()) return;
    if (!backupPasswordIsValid(password)) {
      setError("备份密码至少需要 12 个字符，页面不会保存此密码。");
      return;
    }
    setSaving(true);
    try {
      await invoke("create_encrypted_backup", { password });
      setPassword("");
      await load();
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function previewCleanup() {
    if (saving || !requireControlledStorage()) return;
    setSaving(true);
    try {
      setCleanupPreview(
        await invoke<Record<string, unknown>>("preview_privacy_cleanup"),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function executeCleanup() {
    const cleanupToken = cleanupPreview?.cleanup_token;
    if (
      saving ||
      typeof cleanupToken !== "string" ||
      !requireControlledStorage() ||
      !window.confirm("确认清理已超过保留期的受控语音文件？此操作不可恢复。")
    )
      return;
    setSaving(true);
    try {
      setCleanupPreview(
        await invoke<Record<string, unknown>>("execute_privacy_cleanup", {
          cleanupToken,
        }),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function backupAction(
    backup: Backup,
    action: "verify" | "preview" | "restore" | "delete",
  ) {
    if (saving || !requireControlledStorage()) return;
    if (action !== "delete" && !backupPasswordIsValid(password)) {
      setError("请输入备份密码；密码只用于当前请求。");
      return;
    }
    if (
      action === "restore" &&
      !window.confirm(
        "恢复会覆盖同范围的可恢复配置。确认前已执行恢复预览，仍要继续吗？",
      )
    )
      return;
    if (action === "delete" && !window.confirm("确认删除此加密备份？")) return;
    setSaving(true);
    setNotice(null);
    let completionNotice: string | null = null;
    try {
      if (action === "delete")
        await invoke("delete_encrypted_backup", { backupId: backup.id });
      else if (action === "preview") {
        const preview = await invoke<Record<string, unknown>>(
          "preview_encrypted_backup_restore",
          {
            backupId: backup.id,
            password,
          },
        );
        if (typeof preview.preview_token !== "string")
          throw new Error("恢复预览缺少一次性令牌");
        setBackupRestoreTokens((current) => ({
          ...current,
          [backup.id]: preview.preview_token as string,
        }));
        window.alert(
          `恢复预览：数据库 ${String(preview.database_table_count ?? 0)} 张表、${String(preview.database_row_count ?? 0)} 行，音频 ${String(preview.audio_file_count ?? 0)} 个。`,
        );
      } else {
        const previewToken = backupRestoreTokens[backup.id];
        if (action === "restore" && !previewToken) {
          setError("请先生成该备份的恢复预览，再执行恢复。");
          return;
        }
        const result = await invoke<Record<string, unknown>>(
          action === "verify"
            ? "verify_encrypted_backup"
            : "restore_encrypted_backup",
          {
            backupId: backup.id,
            password,
            ...(action === "restore" ? { previewToken } : {}),
          },
        );
        if (action === "verify") {
          if (
            result.valid !== true ||
            typeof result.format_version !== "number" ||
            typeof result.migration_revision !== "string" ||
            typeof result.file_count !== "number"
          )
            throw new Error("备份验证响应格式无效");
          completionNotice = `备份验证成功：格式版本 ${result.format_version}，迁移版本 ${result.migration_revision}，共校验 ${result.file_count} 个文件。`;
        }
        if (action === "restore")
          setBackupRestoreTokens((current) => {
            const next = { ...current };
            delete next[backup.id];
            return next;
          });
      }
      await load();
      if (completionNotice) setNotice(completionNotice);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function createExport() {
    if (saving || !requireControlledStorage()) return;
    if (password.length < 12) {
      setError("安全导出需要至少 12 个字符的加密密码。");
      return;
    }
    const meetings = split(exportForm.meetings);
    const projects = split(exportForm.projects);
    const people = split(exportForm.people);
    const knowledge = split(exportForm.knowledge);
    let scope: Record<string, unknown>;
    if (exportForm.scopeType === "meeting") {
      if (meetings.length !== 1) {
        setError("请选择并填写一个会议 ID。");
        return;
      }
      scope = { scope_type: "meeting", meeting_id: meetings[0] };
    } else if (exportForm.scopeType === "project") {
      if (projects.length !== 1) {
        setError("请选择并填写一个项目 ID。");
        return;
      }
      scope = { scope_type: "project", project_id: projects[0] };
    } else if (exportForm.scopeType === "person") {
      if (people.length !== 1) {
        setError("请选择并填写一个人物 ID。");
        return;
      }
      scope = { scope_type: "person", person_id: people[0] };
    } else if (exportForm.scopeType === "knowledge") {
      if (knowledge.length === 0) {
        setError("请至少填写一个正式知识 ID。");
        return;
      }
      scope = {
        scope_type: "knowledge",
        knowledge_object_ids: knowledge,
      };
    } else {
      if (!exportForm.createdFrom || !exportForm.createdTo) {
        setError("请选择完整的导出起始时间和结束时间。");
        return;
      }
      const startedAt = new Date(exportForm.createdFrom);
      const endedAt = new Date(exportForm.createdTo);
      if (
        Number.isNaN(startedAt.getTime()) ||
        Number.isNaN(endedAt.getTime()) ||
        endedAt <= startedAt
      ) {
        setError("导出结束时间必须晚于起始时间。");
        return;
      }
      scope = {
        scope_type: "time_range",
        started_at: startedAt.toISOString(),
        ended_at: endedAt.toISOString(),
      };
    }
    const previewPayload = { scope, include_audio: exportForm.includeAudio };
    setSaving(true);
    setNotice(null);
    try {
      const preview = await invoke<Record<string, unknown>>(
        "preview_secure_export",
        { payload: previewPayload },
      );
      if (l3ExportBlocked(preview, settings)) {
        setError("L3 导出默认禁用，请由有权限人员在隐私设置中启用后再操作。");
        return;
      }
      if (
        !window.confirm(
          `风险预览：${Array.isArray(preview.sensitive_risks) ? preview.sensitive_risks.length : 0} 项风险提示${preview.contains_l3 ? "，包含 L3 内容" : ""}。确认创建导出任务？`,
        )
      )
        return;
      const created = parseExportRecord(
        await invoke("create_secure_export", {
          payload: {
            ...previewPayload,
            export_format: exportForm.format,
            password,
            confirm_l3: preview.contains_l3 === true,
          },
        }),
      );
      setExports((current) => mergeById([created], current));
      setExportForm(emptyExport);
      setError(null);
      setNotice("安全导出任务已创建，处理完成后可下载到受控目录。");
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function loadMore(kind: "backup" | "export") {
    const cursor = kind === "backup" ? backupCursor : exportCursor;
    if (!cursor || saving) return;
    setSaving(true);
    try {
      if (kind === "backup") {
        const page = parseBackupPage(
          await invoke("list_encrypted_backups", { cursor, limit: 20 }),
        );
        setBackups((current) => mergeById(current, page.items));
        setBackupCursor(page.next_cursor);
      } else {
        const page = parseExportPage(
          await invoke("list_secure_exports", { cursor, limit: 20 }),
        );
        setExports((current) => mergeById(current, page.items));
        setExportCursor(page.next_cursor);
      }
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function downloadExport(record: ExportRecord) {
    if (saving || !requireControlledStorage() || record.status !== "ready") return;
    setSaving(true);
    try {
      const exportKey = await invoke<string>("download_secure_export", {
        exportId: record.id,
      });
      const url = controlledResourceUrl(exportKey, "secure-export");
      setDownloadUrls((current) => ({ ...current, [record.id]: url }));
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function deleteExport(record: ExportRecord) {
    if (
      saving ||
      !requireControlledStorage() ||
      !window.confirm("确认删除此受控导出文件和导出记录？")
    )
      return;
    setSaving(true);
    try {
      await invoke("delete_secure_export", { exportId: record.id });
      setExports((current) => current.filter((item) => item.id !== record.id));
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page privacy-page">
      <div className="page-heading-actions">
        <div>
          <h1>隐私、备份与安全导出</h1>
          <p>敏感配置、备份密码和导出正文不会写入前端日志或持久化缓存。</p>
        </div>
        <button type="button" disabled={loading} onClick={() => void load()}>
          刷新
        </button>
      </div>
      {runtime?.mode === "dev_local" && (
        <p className="dev-mode-badge">
          本地开发模式：备份与语音文件仅使用开发状态目录。
        </p>
      )}
      {runtime?.mode === "usb_license" && (
        <p className="form-hint">
          USB 授权模式：每次备份、恢复和导出都将重新校验授权 U 盘。
        </p>
      )}
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {notice && (
        <div className="success-banner" role="status" aria-live="polite">
          {notice}
        </div>
      )}
      {loading || !settings || !privacyDraft ? (
        <p>正在读取隐私设置…</p>
      ) : (
        <>
          <form className="privacy-form" onSubmit={save}>
            <h2>隐私设置</h2>
            <label>
              默认会议密级
              <select
                name="meeting_classification"
                value={privacyDraft.default_meeting_classification}
                onChange={(event) =>
                  setPrivacyDraft({
                    ...privacyDraft,
                    default_meeting_classification: event.target.value as PrivacySettings["default_meeting_classification"],
                  })
                }
              >
                <option value="L1">L1</option>
                <option value="L2">L2</option>
                <option value="L3">L3</option>
              </select>
            </label>
            <label>
              默认人物密级
              <select
                name="person_classification"
                value={privacyDraft.default_person_classification}
                onChange={(event) =>
                  setPrivacyDraft({
                    ...privacyDraft,
                    default_person_classification: event.target.value as PrivacySettings["default_person_classification"],
                  })
                }
              >
                <option value="L1">L1</option>
                <option value="L2">L2</option>
                <option value="L3">L3</option>
              </select>
            </label>
            <label>
              问题音频保留（小时）
              <input
                name="question_retention"
                type="number"
                min="1"
                max="4032"
                value={privacyDraft.question_audio_retention_hours}
                onChange={(event) =>
                  setPrivacyDraft({
                    ...privacyDraft,
                    question_audio_retention_hours: Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              回答音频保留（小时）
              <input
                name="answer_retention"
                type="number"
                min="1"
                max="4032"
                value={privacyDraft.answer_audio_retention_hours}
                onChange={(event) =>
                  setPrivacyDraft({
                    ...privacyDraft,
                    answer_audio_retention_hours: Number(event.target.value),
                  })
                }
              />
            </label>
            <label className="checkbox-label">
              <input
                name="third_party_asr_enabled"
                type="checkbox"
                checked={privacyDraft.third_party_asr_enabled}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, third_party_asr_enabled: event.target.checked })
                }
              />
              允许第三方 ASR
            </label>
            <label className="checkbox-label">
              <input
                name="third_party_model_enabled"
                type="checkbox"
                checked={privacyDraft.third_party_model_enabled}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, third_party_model_enabled: event.target.checked })
                }
              />
              允许第三方模型
            </label>
            <label className="checkbox-label">
              <input
                name="third_party_tts_enabled"
                type="checkbox"
                checked={privacyDraft.third_party_tts_enabled}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, third_party_tts_enabled: event.target.checked })
                }
              />
              允许第三方 TTS
            </label>
            <label className="checkbox-label">
              <input
                name="allow_save_voice_answers"
                type="checkbox"
                checked={privacyDraft.allow_save_voice_answers}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, allow_save_voice_answers: event.target.checked })
                }
              />
              允许保存语音回答
            </label>
            <label className="checkbox-label">
              <input
                name="auto_cleanup_enabled"
                type="checkbox"
                checked={privacyDraft.auto_cleanup_enabled}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, auto_cleanup_enabled: event.target.checked })
                }
              />
              自动清理过期音频
            </label>
            <label className="checkbox-label">
              <input
                name="l3_export_enabled"
                type="checkbox"
                checked={privacyDraft.l3_export_enabled}
                onChange={(event) =>
                  setPrivacyDraft({ ...privacyDraft, l3_export_enabled: event.target.checked })
                }
              />
              允许 L3 导出
            </label>
            <button type="submit" disabled={saving}>
              {saving ? "保存中…" : "保存当前版本设置"}
            </button>
          </form>
          <section className="cleanup-section">
            <h2>自动清理预览</h2>
            <p>
              仅检查并清理受控问题/回答音频目录；不会接受或展示任意服务器文件路径。
            </p>
            <div className="card-actions">
              <button
                type="button"
                disabled={saving || !storageAllowed}
                onClick={() => void previewCleanup()}
              >
                预览清理
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={saving || !storageAllowed}
                onClick={() => void executeCleanup()}
              >
                执行清理
              </button>
            </div>
            {cleanupPreview && (
              <p>
                问题音频候选{" "}
                {String(cleanupPreview.question_audio_count ?? 0)}{" "}
                个，回答音频候选{" "}
                {String(cleanupPreview.answer_audio_count ?? 0)} 个。
              </p>
            )}
          </section>
          <section className="backup-section">
            <h2>加密备份与恢复</h2>
            <label>
              当前操作的备份密码
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <p className="form-hint">
              密码只用于本次创建、验证、预览或恢复请求，不会被保存。
            </p>
            <button
              type="button"
              disabled={saving || !storageAllowed}
              onClick={() => void createBackup()}
            >
              创建加密备份
            </button>
            {backups.length === 0 ? (
              <EmptyState>暂无备份。</EmptyState>
            ) : (
              backups.map((backup) => (
                <article className="backup-card" key={backup.id}>
                  <p>
                    {backup.created_at} · {backup.status} · {backup.size_bytes}{" "}
                    字节
                  </p>
                  {backup.verified_at && (
                    <p className="backup-verification-status">
                      已验证 · {backup.verified_at}
                    </p>
                  )}
                  <div className="card-actions">
                    <button
                      type="button"
                      disabled={saving || !storageAllowed}
                      onClick={() => void backupAction(backup, "verify")}
                    >
                      验证
                    </button>
                    <button
                      type="button"
                      disabled={saving || !storageAllowed}
                      onClick={() => void backupAction(backup, "preview")}
                    >
                      恢复预览
                    </button>
                    <button
                      type="button"
                      disabled={saving || !storageAllowed}
                      onClick={() => void backupAction(backup, "restore")}
                    >
                      恢复
                    </button>
                    <button
                      className="danger-button"
                      type="button"
                      disabled={saving || !storageAllowed}
                      onClick={() => void backupAction(backup, "delete")}
                    >
                      删除
                    </button>
                  </div>
                </article>
              ))
            )}
            {backupCursor && (
              <LoadMoreButton
                loading={saving}
                onLoadMore={() => void loadMore("backup")}
              />
            )}
          </section>
          <section className="export-section">
            <h2>安全导出</h2>
            <div className="export-form">
              <label>
                导出范围
                <select
                  value={exportForm.scopeType}
                  onChange={(event) =>
                    setExportForm((current) => ({
                      ...emptyExport,
                      scopeType: event.target.value as ExportForm["scopeType"],
                      format: current.format,
                      includeAudio: current.includeAudio,
                    }))
                  }
                >
                  <option value="meeting">单个会议</option>
                  <option value="project">单个项目</option>
                  <option value="person">单个人物</option>
                  <option value="knowledge">正式知识</option>
                  <option value="time_range">时间范围</option>
                </select>
              </label>
              {exportForm.scopeType === "meeting" && (
                <label>
                  会议 ID
                  <input
                    placeholder="填写一个会议 ID"
                    value={exportForm.meetings}
                    onChange={(event) =>
                      setExportForm((current) => ({
                        ...current,
                        meetings: event.target.value,
                      }))
                    }
                  />
                </label>
              )}
              {exportForm.scopeType === "project" && (
                <label>
                  项目 ID
                  <input
                    placeholder="填写一个项目 ID"
                    value={exportForm.projects}
                    onChange={(event) =>
                      setExportForm((current) => ({
                        ...current,
                        projects: event.target.value,
                      }))
                    }
                  />
                </label>
              )}
              {exportForm.scopeType === "person" && (
                <label>
                  人物 ID
                  <input
                    placeholder="填写一个人物 ID"
                    value={exportForm.people}
                    onChange={(event) =>
                      setExportForm((current) => ({
                        ...current,
                        people: event.target.value,
                      }))
                    }
                  />
                </label>
              )}
              {exportForm.scopeType === "knowledge" && (
                <label>
                  正式知识 ID
                  <textarea
                    placeholder="可填写多个 ID，用逗号或换行分隔"
                    value={exportForm.knowledge}
                    onChange={(event) =>
                      setExportForm((current) => ({
                        ...current,
                        knowledge: event.target.value,
                      }))
                    }
                  />
                </label>
              )}
              {exportForm.scopeType === "time_range" && (
                <>
                  <label>
                    起始时间
                    <input
                      type="datetime-local"
                      value={exportForm.createdFrom}
                      onChange={(event) =>
                        setExportForm((current) => ({
                          ...current,
                          createdFrom: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label>
                    结束时间
                    <input
                      type="datetime-local"
                      value={exportForm.createdTo}
                      onChange={(event) =>
                        setExportForm((current) => ({
                          ...current,
                          createdTo: event.target.value,
                        }))
                      }
                    />
                  </label>
                </>
              )}
              <label>
                格式
                <select
                  value={exportForm.format}
                  onChange={(event) =>
                    setExportForm((current) => ({
                      ...current,
                      format: event.target.value as ExportForm["format"],
                    }))
                  }
                >
                  <option value="json">JSON</option>
                  <option value="markdown">Markdown</option>
                  <option value="csv">CSV</option>
                </select>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={exportForm.includeAudio}
                  onChange={(event) =>
                    setExportForm((current) => ({
                      ...current,
                      includeAudio: event.target.checked,
                    }))
                  }
                />
                包含音频
              </label>
              <button
                type="button"
                disabled={saving || !storageAllowed}
                onClick={() => void createExport()}
              >
                风险预览并创建任务
              </button>
            </div>
            {exports.length === 0 ? (
              <EmptyState>暂无导出任务。</EmptyState>
            ) : (
              exports.map((item) => (
                <article className="export-card" key={item.id}>
                  <p>
                    {item.created_at} · {item.status} · {item.format}{" "}
                    {item.include_audio ? "· 含音频" : ""}
                  </p>
                  <p>
                    {item.error_code ??
                      (item.size_bytes ? `${item.size_bytes} 字节` : "处理中")}
                  </p>
                  {item.status === "ready" && (
                    <div className="card-actions">
                      <button
                        type="button"
                        disabled={saving || !storageAllowed}
                        onClick={() => void downloadExport(item)}
                      >
                        下载到受控目录
                      </button>
                      {downloadUrls[item.id] && (
                        <a href={downloadUrls[item.id]}>打开已下载导出</a>
                      )}
                      <button
                        type="button"
                        className="danger-button"
                        disabled={saving || !storageAllowed}
                        onClick={() => void deleteExport(item)}
                      >
                        删除
                      </button>
                    </div>
                  )}
                  {item.status !== "ready" && (
                    <button
                      type="button"
                      className="danger-button"
                      disabled={saving || !storageAllowed}
                      onClick={() => void deleteExport(item)}
                    >
                      删除
                    </button>
                  )}
                </article>
              ))
            )}
            {exportCursor && (
              <LoadMoreButton
                loading={saving}
                onLoadMore={() => void loadMore("export")}
              />
            )}
          </section>
        </>
      )}
    </section>
  );
}
