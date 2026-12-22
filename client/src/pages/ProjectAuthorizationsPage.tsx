import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  mergeById,
  parseAuthorizationProfile,
  parseAuthorizationProfilePage,
  safeD13Error,
  type AuthorizationProfile,
} from "../domain/d13";
import {
  EmptyState,
  ErrorNotice,
  LoadMoreButton,
} from "../components/PageFeedback";

type FormState = {
  projectId: string;
  name: string;
  classification: string;
  providerPolicy: string;
  requireCitations: boolean;
  requireManualConfirmation: boolean;
  knowledgeTypes: string;
  personIds: string;
  prohibitedTopics: string;
};
const emptyForm: FormState = {
  projectId: "",
  name: "",
  classification: "L2",
  providerPolicy: "private_only",
  requireCitations: true,
  requireManualConfirmation: true,
  knowledgeTypes: "",
  personIds: "",
  prohibitedTopics: "",
};
function split(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );
}

export function ProjectAuthorizationsPage() {
  const [params] = useSearchParams();
  const initialProjectId = params.get("project_id") ?? "";
  const [items, setItems] = useState<AuthorizationProfile[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [form, setForm] = useState<FormState>(() => ({
    ...emptyForm,
    projectId: initialProjectId,
  }));
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (more = false) => {
      if (more && !cursor) return;
      more ? setLoadingMore(true) : setLoading(true);
      try {
        const page = parseAuthorizationProfilePage(
          await invoke("list_project_authorization_profiles", {
            cursor: more ? cursor : undefined,
            projectId: projectId || undefined,
            includeInactive,
            limit: 20,
          }),
        );
        setItems((current) =>
          more ? mergeById(current, page.items) : page.items,
        );
        setCursor(page.next_cursor);
        setError(null);
      } catch (reason) {
        setError(safeD13Error(reason));
      } finally {
        more ? setLoadingMore(false) : setLoading(false);
      }
    },
    [cursor, includeInactive, projectId],
  );

  useEffect(() => {
    void load();
  }, [load]);
  function change<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function create() {
    if (saving) return;
    const allowedObjectTypes = split(form.knowledgeTypes);
    if (!isUuid(form.projectId)) {
      setError("项目 ID 必须是可访问项目的完整 UUID；请从会议详情或项目记录复制。");
      return;
    }
    if (!form.name.trim()) {
      setError("请填写授权卡名称。");
      return;
    }
    if (!allowedObjectTypes.length) {
      setError("正式知识类型白名单至少填写一种类型，例如 decision。");
      return;
    }
    setSaving(true);
    try {
      const created = parseAuthorizationProfile(
        await invoke("create_project_authorization_profile", {
          payload: {
            project_id: form.projectId.trim(),
            name: form.name.trim(),
            classification_max: form.classification,
            allowed_object_types: allowedObjectTypes,
            allowed_person_ids: split(form.personIds),
            forbidden_topics: split(form.prohibitedTopics),
            allowed_provider_policy: form.providerPolicy,
            require_citations: form.requireCitations,
            require_confirmation: form.requireManualConfirmation,
          },
        }),
      );
      setItems((current) => mergeById([created], current));
      setShowForm(false);
      setForm(emptyForm);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page authorization-list-page">
      <div className="page-heading-actions">
        <div>
          <h1>项目授权卡</h1>
          <p>授权卡定义对外回答的项目范围、密级上限和禁止主题。</p>
        </div>
        <button type="button" onClick={() => setShowForm((value) => !value)}>
          {showForm ? "取消" : "新建授权卡"}
        </button>
      </div>
      <div className="filter-bar">
        <label>
          项目 ID
          <input
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(event) => setIncludeInactive(event.target.checked)}
          />
          显示已停用
        </label>
        <button type="button" onClick={() => void load()} disabled={loading}>
          刷新
        </button>
      </div>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {showForm && (
        <div className="authorization-form">
          <label>
            项目 ID
            <input
              value={form.projectId}
              onChange={(event) => change("projectId", event.target.value)}
              placeholder="从会议详情复制项目 UUID"
            />
          </label>
          <label>
            名称
            <input
              value={form.name}
              onChange={(event) => change("name", event.target.value)}
            />
          </label>
          <label>
            密级上限
            <select
              value={form.classification}
              onChange={(event) => change("classification", event.target.value)}
            >
              <option value="L1">L1</option>
              <option value="L2">L2</option>
              <option value="L3">L3</option>
            </select>
          </label>
          <label>
            供应商策略
            <select
              value={form.providerPolicy}
              onChange={(event) => change("providerPolicy", event.target.value)}
            >
              <option value="private_only">仅私有处理</option>
              <option value="allow_approved_third_party">允许已批准第三方供应商</option>
            </select>
          </label>
          <label>
            正式知识类型白名单（逗号分隔）
            <input
              value={form.knowledgeTypes}
              onChange={(event) => change("knowledgeTypes", event.target.value)}
              placeholder="必填，例如 decision"
            />
          </label>
          <label>
            人物白名单 ID（逗号分隔）
            <textarea
              value={form.personIds}
              onChange={(event) => change("personIds", event.target.value)}
            />
          </label>
          <label>
            禁止主题（逗号分隔）
            <textarea
              value={form.prohibitedTopics}
              onChange={(event) =>
                change("prohibitedTopics", event.target.value)
              }
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.requireCitations}
              onChange={(event) =>
                change("requireCitations", event.target.checked)
              }
            />
            必须引用
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.requireManualConfirmation}
              onChange={(event) =>
                change("requireManualConfirmation", event.target.checked)
              }
            />
            需要人工确认
          </label>
          <p className="form-hint">
            创建后默认停用；启用、停用和高风险范围调整都会要求二次确认。
          </p>
          <button type="button" disabled={saving} onClick={() => void create()}>
            {saving ? "创建中…" : "创建授权卡"}
          </button>
        </div>
      )}
      {loading ? (
        <p>正在加载授权卡…</p>
      ) : items.length === 0 ? (
        <EmptyState>暂无符合筛选条件的授权卡。</EmptyState>
      ) : (
        <div className="authorization-list">
          {items.map((profile) => (
            <article className="authorization-card" key={profile.id}>
              <div>
                <h2>{profile.name}</h2>
                <p>
                  项目 {profile.project_id} · {profile.classification_max} ·{" "}
                  {profile.is_active ? "已启用" : "已停用"}
                </p>
                <p>
                  知识类型 {profile.knowledge_type_whitelist.length}{" "}
                  项，人物白名单 {profile.person_whitelist.length} 人，禁止主题{" "}
                  {profile.prohibited_topic_count} 项。
                </p>
              </div>
              <Link
                className="button-link"
                to={`/project-authorizations/${profile.id}`}
              >
                查看与编辑
              </Link>
            </article>
          ))}
        </div>
      )}
      {cursor && (
        <LoadMoreButton
          loading={loadingMore}
          onLoadMore={() => void load(true)}
        />
      )}
    </section>
  );
}
