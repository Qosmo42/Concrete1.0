import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  parseAuthorizationProfile,
  safeD13Error,
  type AuthorizationProfile,
} from "../domain/d13";
import { ErrorNotice } from "../components/PageFeedback";

function join(items: string[]) {
  return items.join(", ");
}
function split(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function ProjectAuthorizationDetailPage() {
  const { profileId = "" } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<AuthorizationProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    if (!profileId) return;
    try {
      setProfile(
        parseAuthorizationProfile(
          await invoke("get_project_authorization_profile", { profileId }),
        ),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    }
  }, [profileId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || saving) return;
    const data = new FormData(event.currentTarget);
    if (
      !window.confirm(
        "确认保存授权范围调整？扩大密级、知识类型或人物范围会影响后续对外回答。",
      )
    )
      return;
    setSaving(true);
    try {
      const updated = parseAuthorizationProfile(
        await invoke("update_project_authorization_profile", {
          profileId,
          payload: {
            name: String(data.get("name") ?? "").trim(),
            classification_max: data.get("classification_max"),
            allowed_object_types: split(
              String(data.get("knowledge_types") ?? ""),
            ),
            allowed_person_ids: split(String(data.get("person_ids") ?? "")),
            forbidden_topics: split(String(data.get("topics") ?? "")),
            allowed_provider_policy: data.get("provider_policy"),
            require_citations: data.get("require_citations") === "on",
            require_confirmation:
              data.get("require_manual_confirmation") === "on",
            expected_version: profile.version,
          },
        }),
      );
      setProfile(updated);
      setEditing(false);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function transition(action: "enable" | "disable" | "delete") {
    if (!profile || saving) return;
    const highRisk = action === "enable" || action === "delete";
    if (
      highRisk &&
      !window.confirm(
        action === "enable"
          ? "确认启用这张授权卡？它将允许符合范围的对外问答。"
          : "确认软删除这张授权卡？历史审计会保留。",
      )
    )
      return;
    setSaving(true);
    try {
      if (action === "delete") {
        await invoke("delete_project_authorization_profile", {
          profileId,
          expectedVersion: profile.version,
        });
        navigate("/project-authorizations", { replace: true });
        return;
      }
      const command =
        action === "enable"
          ? "enable_project_authorization_profile"
          : "disable_project_authorization_profile";
      setProfile(
        parseAuthorizationProfile(
          await invoke(command, {
            profileId,
            expectedVersion: profile.version,
          }),
        ),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function loadPreview() {
    try {
      setPreview(
        await invoke("preview_project_authorization_profile", { profileId }),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    }
  }

  return (
    <section className="page authorization-detail-page">
      <Link to="/project-authorizations">返回授权卡列表</Link>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {!profile ? (
        <p>正在加载授权卡…</p>
      ) : (
        <>
          <div className="page-heading-actions">
            <div>
              <h1>{profile.name}</h1>
              <p>
                项目 {profile.project_id} · 密级上限{" "}
                {profile.classification_max} ·{" "}
                {profile.is_active ? "已启用" : "已停用"}
              </p>
            </div>
            <div className="card-actions">
              <button
                type="button"
                onClick={() => setEditing((value) => !value)}
                disabled={saving}
              >
                {editing ? "取消编辑" : "编辑"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void transition(profile.is_active ? "disable" : "enable")
                }
              >
                {profile.is_active ? "停用" : "启用"}
              </button>
              <button
                className="danger-button"
                type="button"
                disabled={saving}
                onClick={() => void transition("delete")}
              >
                软删除
              </button>
            </div>
          </div>
          {editing ? (
            <form className="authorization-form" onSubmit={save}>
              <label>
                名称
                <input name="name" defaultValue={profile.name} required />
              </label>
              <label>
                密级上限
                <select
                  name="classification_max"
                  defaultValue={profile.classification_max}
                >
                  <option value="L1">L1</option>
                  <option value="L2">L2</option>
                  <option value="L3">L3</option>
                </select>
              </label>
              <label>
                供应商策略
                <select
                  name="provider_policy"
                  defaultValue={profile.provider_policy}
                >
                  <option value="private_only">仅私有处理</option>
                  <option value="allow_approved_third_party">允许已批准第三方供应商</option>
                </select>
              </label>
              <label>
                正式知识类型白名单
                <input
                  name="knowledge_types"
                  defaultValue={join(profile.knowledge_type_whitelist)}
                />
              </label>
              <label>
                人物白名单 ID
                <textarea
                  name="person_ids"
                  defaultValue={join(profile.person_whitelist)}
                />
              </label>
              <label>
                禁止主题
                <textarea
                  name="topics"
                  defaultValue={join(profile.prohibited_topics ?? [])}
                />
              </label>
              <label className="checkbox-label">
                <input
                  name="require_citations"
                  type="checkbox"
                  defaultChecked={profile.require_citations}
                />
                必须引用
              </label>
              <label className="checkbox-label">
                <input
                  name="require_manual_confirmation"
                  type="checkbox"
                  defaultChecked={profile.require_manual_confirmation}
                />
                需要人工确认
              </label>
              <button type="submit" disabled={saving}>
                {saving ? "保存中…" : "保存（携带当前版本）"}
              </button>
            </form>
          ) : (
            <>
              <dl className="detail-grid">
                <div>
                  <dt>供应商策略</dt>
                  <dd>{profile.provider_policy}</dd>
                </div>
                <div>
                  <dt>知识类型</dt>
                  <dd>{join(profile.knowledge_type_whitelist) || "全部"}</dd>
                </div>
                <div>
                  <dt>人物白名单</dt>
                  <dd>{profile.person_whitelist.length} 人</dd>
                </div>
                <div>
                  <dt>禁止主题</dt>
                  <dd>{profile.prohibited_topic_count} 项</dd>
                </div>
                <div>
                  <dt>必须引用</dt>
                  <dd>{profile.require_citations ? "是" : "否"}</dd>
                </div>
                <div>
                  <dt>人工确认</dt>
                  <dd>{profile.require_manual_confirmation ? "是" : "否"}</dd>
                </div>
              </dl>
              <button type="button" onClick={() => void loadPreview()}>
                预览授权范围
              </button>
              {preview && (
                <div className="scope-preview">
                  <h2>授权范围预览</h2>
                  <p>
                    可回答正式知识{" "}
                    {String(preview.allowed_knowledge_count ?? 0)} 条；可用人物{" "}
                    {String(preview.allowed_person_count ?? 0)} 人。
                  </p>
                  <p>预览只展示数量和规则，不展示禁止内容正文。</p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
