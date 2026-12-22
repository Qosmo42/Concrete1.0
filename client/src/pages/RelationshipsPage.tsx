import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  parseRelationshipDetail,
  parseRelationshipGraph,
  safeD13Error,
  type RelationshipDetail,
  type RelationshipGraph,
} from "../domain/d13";
import {
  relationshipEvidencePath,
  relationshipGraphRequest,
} from "../domain/governance";
import { EmptyState, ErrorNotice } from "../components/PageFeedback";

type Filters = {
  keyword: string;
  projectId: string;
  relationshipType: string;
  status: string;
  confirmedOnly: boolean;
  createdFrom: string;
  createdTo: string;
};
const initialFilters: Filters = {
  keyword: "",
  projectId: "",
  relationshipType: "",
  status: "",
  confirmedOnly: true,
  createdFrom: "",
  createdTo: "",
};

function nodePosition(index: number, total: number) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(total)));
  return {
    x: 90 + (index % columns) * 190,
    y: 70 + Math.floor(index / columns) * 120,
  };
}

export function RelationshipsPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [graph, setGraph] = useState<RelationshipGraph | null>(null);
  const [selected, setSelected] = useState<RelationshipDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = parseRelationshipGraph(await invoke<unknown>(
        "get_relationship_graph",
        relationshipGraphRequest(filters),
      ));
      setGraph(data);
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
      setGraph(null);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const positions = useMemo(
    () =>
      new Map(
        (graph?.nodes ?? []).map((node, index, all) => [
          node.id,
          nodePosition(index, all.length),
        ]),
      ),
    [graph],
  );
  const width = Math.max(
    620,
    Math.ceil(Math.sqrt(graph?.nodes.length ?? 0)) * 190 + 120,
  );
  const height = Math.max(
    240,
    Math.ceil(
      (graph?.nodes.length ?? 0) /
        Math.max(1, Math.ceil(Math.sqrt(graph?.nodes.length ?? 0))),
    ) *
      120 +
      100,
  );

  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function openEdge(id: string) {
    try {
      setSelected(
        parseRelationshipDetail(
          await invoke("get_person_relationship", { relationshipId: id }),
        ),
      );
      setError(null);
    } catch (reason) {
      setError(safeD13Error(reason));
    }
  }

  return (
    <section className="page relationships-page">
      <div className="page-heading-actions">
        <div>
          <h1>关系图谱</h1>
          <p>仅展示当前身份可访问的人员、项目和关系证据元数据。</p>
        </div>
        <Link className="button-link" to="/people">
          查看人物
        </Link>
      </div>
      <div className="filter-bar relationship-filters">
        <label>
          人物搜索
          <input
            value={filters.keyword}
            onChange={(event) => update("keyword", event.target.value)}
          />
        </label>
        <label>
          项目 ID
          <input
            value={filters.projectId}
            onChange={(event) => update("projectId", event.target.value)}
          />
        </label>
        <label>
          关系类型
          <input
            value={filters.relationshipType}
            onChange={(event) =>
              update("relationshipType", event.target.value.toLowerCase())
            }
          />
        </label>
        <label>
          审核状态
          <select
            value={filters.status}
            onChange={(event) => update("status", event.target.value)}
          >
            <option value="">全部</option>
            <option value="needs_review">待审核</option>
            <option value="confirmed">已确认</option>
            <option value="rejected">已拒绝</option>
          </select>
        </label>
        <label>
          起始时间
          <input
            type="date"
            value={filters.createdFrom}
            onChange={(event) => update("createdFrom", event.target.value)}
          />
        </label>
        <label>
          结束时间
          <input
            type="date"
            value={filters.createdTo}
            onChange={(event) => update("createdTo", event.target.value)}
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={filters.confirmedOnly}
            onChange={(event) => update("confirmedOnly", event.target.checked)}
          />
          只看已确认
        </label>
        <button type="button" onClick={() => void load()} disabled={loading}>
          刷新
        </button>
      </div>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {loading ? (
        <p>正在加载关系图谱…</p>
      ) : !graph || graph.nodes.length === 0 ? (
        <EmptyState>当前筛选范围没有可展示的关系。</EmptyState>
      ) : (
        <>
          {graph.truncated && (
            <p className="warning-banner">
              节点过多，请缩小人物、项目、类型或时间范围后查看。
            </p>
          )}
          <div className="relationship-graph-scroll">
            <svg
              className="relationship-graph"
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="人物关系图谱"
            >
              <defs>
                <marker
                  id="relationship-arrow"
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,0 L8,4 L0,8 z" />
                </marker>
              </defs>
              {graph.edges.map((edge) => {
                const source = positions.get(edge.source_person_id);
                const target = positions.get(edge.target_person_id);
                if (!source || !target) return null;
                return (
                  <g
                    key={edge.id}
                    className={`relationship-edge status-${edge.status}`}
                    onClick={() => void openEdge(edge.id)}
                    role="button"
                    tabIndex={0}
                  >
                    <line
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      markerEnd="url(#relationship-arrow)"
                    />
                    <text
                      x={(source.x + target.x) / 2}
                      y={(source.y + target.y) / 2 - 7}
                    >
                      {edge.relationship_type} · {edge.evidence_count}证据
                    </text>
                  </g>
                );
              })}
              {graph.nodes.map((node) => {
                const position = positions.get(node.id)!;
                return (
                  <g
                    key={node.id}
                    className="relationship-node"
                    onClick={() => navigate(`/people/${node.id}`)}
                    role="button"
                    tabIndex={0}
                  >
                    <circle cx={position.x} cy={position.y} r="35" />
                    <text x={position.x} y={position.y + 4}>
                      {node.display_name.slice(0, 12)}
                    </text>
                    <text
                      className="node-meta"
                      x={position.x}
                      y={position.y + 54}
                    >
                      {node.classification}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </>
      )}
      {selected && (
        <aside className="evidence-drawer" aria-label="关系证据">
          <div className="page-heading-actions">
            <h2>
              {selected.source_person_name} → {selected.target_person_name}
            </h2>
            <button type="button" onClick={() => setSelected(null)}>
              关闭
            </button>
          </div>
          <p>
            {selected.relationship_type} · {selected.status} ·{" "}
            {selected.classification}
          </p>
          <p>{selected.description ?? "未填写说明"}</p>
          <h3>来源证据</h3>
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
