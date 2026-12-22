import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  mergeById,
  parseRelationshipDetail,
  parseRelationshipPage,
  safeD13Error,
  type RelationshipDetail,
  type PersonRelationship,
} from "../../domain/d13";
import {
  buildRelationshipCreatePayload,
  relationshipEvidencePath,
  relationshipReviewActions,
  type RelationshipCreatePayload,
} from "../../domain/governance";
import type { Classification } from "../../domain/d13";
import type { Person } from "../../domain/people";
import { EmptyState, ErrorNotice, LoadMoreButton } from "../PageFeedback";

type Props = {
  personId: string;
  projectId: string | null;
  classification: Classification;
  disabled: boolean;
  onProjectRequired: () => void;
};
type PeoplePage = { items: Person[]; next_cursor: string | null };

type CandidateEvidence = {
  id: string;
  title: string;
  source_segment_ids: string[];
};

type CandidatePage = { items: CandidateEvidence[]; next_cursor: string | null };

type EvidenceSegment = {
  id: string;
  text: string;
  startMs: number;
};

type RelationshipForm = {
  targetPersonId: string;
  relationshipType: string;
  title: string;
  meetingId: string;
  candidateId: string;
  segmentId: string;
  sourceContentHash: string;
  description: string;
};

const initialForm: RelationshipForm = {
  targetPersonId: "",
  relationshipType: "",
  title: "",
  meetingId: "",
  candidateId: "",
  segmentId: "",
  sourceContentHash: "",
  description: "",
};

function parseCandidatePage(value: unknown): CandidatePage {
  if (!value || typeof value !== "object") throw new Error("候选证据响应无效");
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.items)) throw new Error("候选证据列表无效");
  return {
    items: data.items.flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const item = raw as Record<string, unknown>;
      if (
        typeof item.id !== "string" ||
        typeof item.title !== "string" ||
        !Array.isArray(item.source_segment_ids) ||
        item.source_segment_ids.some((id) => typeof id !== "string")
      ) return [];
      return [{
        id: item.id,
        title: item.title,
        source_segment_ids: item.source_segment_ids as string[],
      }];
    }),
    next_cursor: typeof data.next_cursor === "string" ? data.next_cursor : null,
  };
}

function parseEvidenceSegments(value: unknown): EvidenceSegment[] {
  if (!value || typeof value !== "object") return [];
  const data = value as Record<string, unknown>;
  const items = Array.isArray(data.segments) ? data.segments : Array.isArray(data.items) ? data.items : [];
  return items.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.segment_id !== "string" || typeof item.text !== "string") return [];
    return [{
      id: item.segment_id,
      text: item.text,
      startMs: typeof item.start_ms === "number" ? item.start_ms : 0,
    }];
  });
}

async function sha256Text(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((item) => item.toString(16).padStart(2, "0")).join("");
}

export function PersonRelationshipPanel({
  personId,
  projectId,
  classification,
  disabled,
  onProjectRequired,
}: Props) {
  const [items, setItems] = useState<PersonRelationship[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<RelationshipForm>(initialForm);
  const [people, setPeople] = useState<Person[]>([]);
  const [personKeyword, setPersonKeyword] = useState("");
  const [candidates, setCandidates] = useState<CandidateEvidence[]>([]);
  const [evidenceSegments, setEvidenceSegments] = useState<EvidenceSegment[]>([]);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<PersonRelationship | null>(null);
  const [selected, setSelected] = useState<RelationshipDetail | null>(null);

  const load = useCallback(
    async (more = false) => {
      if (more && !cursor) return;
      if (more) setLoadingMore(true);
      else setLoading(true);
      try {
        const page = parseRelationshipPage(
          await invoke("list_person_relationships", {
            personId,
            cursor: more ? cursor : undefined,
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
        if (more) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [cursor, personId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!showForm) return;
    const handle = window.setTimeout(() => {
      void invoke<PeoplePage>("list_people", {
        cursor: undefined,
        keyword: personKeyword || undefined,
        organization: undefined,
        projectId: projectId ?? undefined,
        classification,
        limit: 20,
      })
        .then((page) =>
          setPeople(page.items.filter((person) => person.id !== personId)),
        )
        .catch(() => setPeople([]));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [classification, personId, personKeyword, projectId, showForm]);

  function change(name: keyof RelationshipForm, value: string) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function loadEvidence() {
    const meetingId = form.meetingId.trim();
    if (!meetingId || loadingEvidence) return;
    setLoadingEvidence(true);
    try {
      const [candidateResponse, transcriptResponse] = await Promise.all([
        invoke<unknown>("list_analysis_candidates", {
          cursor: undefined,
          meetingId,
          category: undefined,
          reviewStatus: undefined,
          limit: 100,
        }),
        invoke<unknown>("get_meeting_transcript", { meetingId }),
      ]);
      const availableCandidates = parseCandidatePage(candidateResponse).items;
      setCandidates(availableCandidates);
      setEvidenceSegments(parseEvidenceSegments(transcriptResponse));
      setForm((current) => ({
        ...current,
        candidateId: "",
        segmentId: "",
        sourceContentHash: "",
      }));
      setError(
        availableCandidates.length
          ? null
          : "该会议没有可用分析候选，不能创建无来源关系。",
      );
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setLoadingEvidence(false);
    }
  }

  async function selectEvidenceSegment(segmentId: string) {
    const segment = evidenceSegments.find((item) => item.id === segmentId);
    if (!segment) {
      change("segmentId", "");
      change("sourceContentHash", "");
      return;
    }
    try {
      const sourceContentHash = await sha256Text(segment.text);
      setForm((current) => ({ ...current, segmentId, sourceContentHash }));
      setError(null);
    } catch {
      setError("无法计算真实来源分段的校验值，请重试。");
    }
  }

  const selectedCandidate = candidates.find((item) => item.id === form.candidateId) ?? null;
  const selectableSegments = evidenceSegments.filter((item) =>
    selectedCandidate?.source_segment_ids.includes(item.id),
  );

  async function create() {
    if (saving || !projectId) return;
    let payload: RelationshipCreatePayload;
    try {
      payload = buildRelationshipCreatePayload(personId, {
        targetPersonId: form.targetPersonId,
        relationshipType: form.relationshipType,
        title: form.title,
        projectId,
        classification,
        meetingId: form.meetingId,
        candidateId: form.candidateId,
        segmentId: form.segmentId,
        sourceContentHash: form.sourceContentHash,
        description: form.description,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "关系来源信息无效");
      return;
    }
    setSaving(true);
    try {
      const detail = parseRelationshipDetail(
        await invoke("create_person_relationship", {
          payload,
        }),
      );
      setItems((current) => mergeById([detail], current));
      setShowForm(false);
      setForm(initialForm);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setSaving(false);
    }
  }

  async function mutate(
    item: PersonRelationship,
    action: "confirm" | "reject" | "delete",
  ) {
    if (busyId) return;
    if (
      action === "delete" &&
      !window.confirm("确认删除该关系？删除不会修改任何逐字稿或人物历史。")
    )
      return;
    setBusyId(item.id);
    try {
      const command =
        action === "confirm"
          ? "confirm_person_relationship"
          : action === "reject"
            ? "reject_person_relationship"
            : "delete_person_relationship";
      const updated = parseRelationshipDetail(
        await invoke(command, {
          relationshipId: item.id,
          expectedVersion: item.version,
        }),
      );
      setItems((current) =>
        action === "delete"
          ? current.filter((entry) => entry.id !== updated.id)
          : current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setBusyId(null);
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || busyId) return;
    const data = new FormData(event.currentTarget);
    const relationshipType = String(data.get("relationship_type") ?? "")
      .trim()
      .toLowerCase();
    if (!/^[a-z][a-z0-9_-]*$/.test(relationshipType)) {
      setError("关系类型只能包含小写字母、数字、下划线或连字符");
      return;
    }
    setBusyId(editing.id);
    try {
      const updated = parseRelationshipDetail(
        await invoke("update_person_relationship", {
          relationshipId: editing.id,
          payload: {
            relationship_type: relationshipType,
            description: String(data.get("description") ?? "").trim() || null,
            expected_version: editing.version,
          },
        }),
      );
      setItems((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditing(null);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    } finally {
      setBusyId(null);
    }
  }

  async function showEvidence(item: PersonRelationship) {
    try {
      setSelected(
        parseRelationshipDetail(
          await invoke("get_person_relationship", { relationshipId: item.id }),
        ),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    }
  }

  return (
    <section
      className="relationship-panel"
      aria-labelledby="person-relationships-heading"
    >
      <div className="section-heading">
        <div>
          <h2 id="person-relationships-heading">人物关系</h2>
          <p>每条关系都必须由当前项目中的真实会议分段佐证。</p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!projectId) {
              onProjectRequired();
              return;
            }
            setShowForm((value) => !value);
          }}
        >
          {showForm ? "取消新建" : "新建关系"}
        </button>
      </div>
      {!projectId && (
        <p className="status-failed">
          该人物未绑定项目。请先在人物资料中填写与证据会议一致的项目 ID。
          <button type="button" onClick={onProjectRequired}>绑定项目</button>
        </p>
      )}
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {showForm && (
        <div className="relationship-form">
          <label>
            搜索目标人物
            <input
              value={personKeyword}
              onChange={(event) => setPersonKeyword(event.target.value)}
              placeholder="输入姓名检索"
            />
          </label>
          <label>
            目标人物
            <select
              value={form.targetPersonId}
              onChange={(event) => change("targetPersonId", event.target.value)}
            >
              <option value="">请选择已有人物</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.display_name}（{person.organization ?? "未填组织"}）
                </option>
              ))}
            </select>
          </label>
          <label>
            关系类型
            <select
              value={form.relationshipType}
              onChange={(event) => change("relationshipType", event.target.value)}
            >
              <option value="">请选择关系类型</option>
              <option value="colleague">同事</option>
              <option value="supervisor_subordinate">上下级（当前人物 → 目标人物）</option>
              <option value="customer">客户</option>
              <option value="partner">合作伙伴</option>
              <option value="project_member">项目成员</option>
              <option value="supplier">供应商</option>
              <option value="custom">自定义</option>
            </select>
          </label>
          <label>
            关系标题
            <input
              value={form.title}
              onChange={(event) => change("title", event.target.value)}
              maxLength={255}
              placeholder="例如：项目汇报关系"
            />
          </label>
          <label>
            来源会议 ID
            <input
              value={form.meetingId}
              onChange={(event) => change("meetingId", event.target.value)}
              placeholder="从真实会议复制 ID"
            />
          </label>
          <button
            type="button"
            disabled={loadingEvidence || !form.meetingId.trim()}
            onClick={() => void loadEvidence()}
          >
            {loadingEvidence ? "读取证据中…" : "读取该会议的真实候选和分段"}
          </button>
          <label>
            来源分析候选
            <select
              value={form.candidateId}
              onChange={(event) => {
                change("candidateId", event.target.value)
                change("segmentId", "")
                change("sourceContentHash", "")
              }}
              disabled={!candidates.length}
            >
              <option value="">请选择真实候选</option>
              {candidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            来源逐字稿分段
            <select
              value={form.segmentId}
              onChange={(event) => void selectEvidenceSegment(event.target.value)}
              disabled={!selectedCandidate}
            >
              <option value="">请选择候选引用的真实分段</option>
              {selectableSegments.map((segment) => (
                <option key={segment.id} value={segment.id}>
                  {Math.floor(segment.startMs / 1000)} 秒 · {segment.text.slice(0, 36)}
                </option>
              ))}
            </select>
          </label>
          <label>
            来源内容 SHA-256
            <input
              value={form.sourceContentHash}
              onChange={(event) => change("sourceContentHash", event.target.value.toLowerCase())}
              placeholder="真实逐字稿分段的 64 位哈希"
              pattern="[0-9a-fA-F]{64}"
            />
          </label>
          <label>
            关系说明
            <textarea
              value={form.description}
              onChange={(event) => change("description", event.target.value)}
              maxLength={1000}
            />
          </label>
          <p className="form-hint">
            提交后由服务端校验项目、密级、人物、会议与分段；页面不会保存逐字稿正文。
          </p>
          <button type="button" disabled={saving} onClick={() => void create()}>
            {saving ? "提交中…" : "提交待审核关系"}
          </button>
        </div>
      )}
      {loading ? (
        <p>正在加载关系…</p>
      ) : items.length === 0 ? (
        <EmptyState>暂无可访问的关系。</EmptyState>
      ) : (
        <div className="relationship-list">
          {items.map((item) => {
            const reviewActions = relationshipReviewActions(item.status);

            return (
            <article className="relationship-card" key={item.id}>
              <div>
                <Link to={`/people/${item.source_person_id}`}>
                  {item.source_person_name}
                </Link>
                <span aria-hidden="true"> → </span>
                <Link to={`/people/${item.target_person_id}`}>
                  {item.target_person_name}
                </Link>
                <strong>{item.relationship_type}</strong>
              </div>
              <p>
                {item.description ?? "未填写说明"} · {item.classification} ·{" "}
                {item.evidence_count} 条证据 · {item.status}
              </p>
              {editing?.id === item.id && (
                <form className="relationship-edit-form" onSubmit={saveEdit}>
                  <label>
                    关系类型
                    <input
                      name="relationship_type"
                      defaultValue={item.relationship_type}
                      pattern="[a-z][a-z0-9_-]*"
                      required
                    />
                  </label>
                  <label>
                    关系说明
                    <textarea
                      name="description"
                      defaultValue={item.description ?? ""}
                      maxLength={1000}
                    />
                  </label>
                  <button type="submit" disabled={busyId === item.id}>
                    保存
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => setEditing(null)}
                  >
                    取消
                  </button>
                </form>
              )}
              <div className="card-actions">
              {reviewActions.canConfirm && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === item.id || disabled}
                      onClick={() => void mutate(item, "confirm")}
                    >
                      确认
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id || disabled}
                      onClick={() => void mutate(item, "reject")}
                    >
                      拒绝
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busyId === item.id || disabled}
                  onClick={() => setEditing(item)}
                >
                  编辑
                </button>
                <button type="button" onClick={() => void showEvidence(item)}>
                  查看来源证据
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={busyId === item.id || disabled}
                  onClick={() => void mutate(item, "delete")}
                >
                  删除
                </button>
              </div>
            </article>
            );
          })}
        </div>
      )}
      {cursor && (
        <LoadMoreButton
          loading={loadingMore}
          onLoadMore={() => void load(true)}
        />
      )}
      {selected && (
        <aside className="evidence-drawer" aria-label="关系来源证据">
          <div className="page-heading-actions">
            <h3>关系来源证据</h3>
            <button type="button" onClick={() => setSelected(null)}>
              关闭
            </button>
          </div>
          {selected.evidence.map((evidence) => (
            <div className="evidence-item" key={evidence.id}>
              <span>
                会议 {evidence.meeting_id.slice(0, 8)}… / 分段{" "}
                {evidence.segment_id.slice(0, 8)}…
              </span>
              <Link to={relationshipEvidencePath({
                meeting_id: evidence.locator.meeting_id,
                segment_id: evidence.locator.segment_id ?? evidence.segment_id,
                start_ms: evidence.locator.start_ms,
              })}>
                定位逐字稿和音频
              </Link>
            </div>
          ))}
        </aside>
      )}
    </section>
  );
}
