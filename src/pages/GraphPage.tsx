import { useEffect, useMemo, useState } from 'react';
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react';
import { Search } from 'lucide-react';
import { apiRequest, humanizeLabel } from '../lib/api';
import { ErrorBanner, LoadingRows, NoticeBanner, PageHeading, StatusText } from '../components/SharedUI';
import type { CaseRecord, EntityEdgeRecord, EntityNodeRecord } from '../types/sentrix';

const NODE_PALETTE: Record<string, { border: string; bg: string; text: string }> = {
  case: { border: '#172B43', bg: '#172B43', text: '#FFFFFF' },
  domain: { border: '#2865A6', bg: '#FFFFFF', text: '#202C39' },
  upi: { border: '#49836C', bg: '#FFFFFF', text: '#202C39' },
  phone: { border: '#64748B', bg: '#FFFFFF', text: '#202C39' },
  ip: { border: '#B94D4D', bg: '#FFFFFF', text: '#202C39' },
};

export function GraphPage({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const [nodesData, setNodesData] = useState<EntityNodeRecord[]>([]);
  const [edgesData, setEdgesData] = useState<EntityEdgeRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [hideUnverified, setHideUnverified] = useState(false);
  const [selectedEdge, setSelectedEdge] = useState<EntityEdgeRecord | null>(null);
  const [selectedNode, setSelectedNode] = useState<EntityNodeRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases').then((res) => setCases(res.cases)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (caseFilter !== 'all') params.set('caseId', caseFilter);
    if (hideUnverified) params.set('hideUnverified', '1');
    setLoading(true);
    apiRequest<{ nodes: EntityNodeRecord[]; edges: EntityEdgeRecord[] }>(`/api/v1/intelligence/graph?${params.toString()}`)
      .then((res) => {
        setNodesData(res.nodes);
        setEdgesData(res.edges);
        setSelectedEdge(null);
        setSelectedNode(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load relationship graph.'))
      .finally(() => setLoading(false));
  }, [caseFilter, hideUnverified]);

  const { rfNodes, rfEdges } = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    const visibleNodes = needle
      ? nodesData.filter((n) => n.label.toLowerCase().includes(needle) || n.type.toLowerCase().includes(needle))
      : nodesData;
    const nodeIds = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = edgesData.filter((e) => nodeIds.has(e.sourceId) && nodeIds.has(e.targetId));

    const caseNodes = visibleNodes.filter((n) => n.type === 'case');
    const indNodes = visibleNodes.filter((n) => n.type !== 'case');

    const positioned: Node[] = [];
    caseNodes.forEach((n, idx) => {
      const style = NODE_PALETTE.case;
      positioned.push({
        id: n.id,
        position: { x: 40, y: 40 + idx * 100 },
        data: { label: `${n.label}` },
        style: {
          background: style.bg,
          color: style.text,
          border: `1.5px solid ${style.border}`,
          borderRadius: 6,
          fontSize: 12,
          fontWeight: 600,
          fontFamily: '"IBM Plex Mono", monospace',
          padding: '9px 12px',
          width: 195,
        },
      });
    });

    indNodes.forEach((n, idx) => {
      const style = NODE_PALETTE[n.type] ?? NODE_PALETTE.phone;
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      positioned.push({
        id: n.id,
        position: { x: 360 + col * 270, y: 35 + row * 115 },
        data: { label: `${n.type.toUpperCase()} · ${n.label}` },
        style: {
          background: style.bg,
          color: style.text,
          border: `1.5px solid ${style.border}`,
          borderRadius: 6,
          fontSize: 11,
          fontFamily: '"IBM Plex Mono", monospace',
          padding: '9px 12px',
          width: 240,
        },
      });
    });

    const formattedEdges: Edge[] = visibleEdges.map((e) => ({
      id: e.id,
      source: e.sourceId,
      target: e.targetId,
      label: humanizeLabel(e.relationshipType),
      style: {
        stroke: e.reviewStatus === 'approved' ? '#49836C' : e.reviewStatus === 'needs_verification' ? '#B94D4D' : '#477CAC',
        strokeWidth: selectedEdge?.id === e.id ? 2.6 : 1.4,
      },
      labelStyle: { fill: '#475569', fontSize: 10, fontFamily: '"IBM Plex Sans", sans-serif' },
      labelBgStyle: { fill: '#FAFBFB', fillOpacity: 0.95 },
    }));

    return { rfNodes: positioned, rfEdges: formattedEdges };
  }, [nodesData, edgesData, selectedEdge, searchTerm]);

  return (
    <div className="space-y-4">
      <PageHeading
        title="Identity Intelligence Graph"
        subtitle="Explore relationships among submitted cases, domains, UPI handles, phone numbers, and relay IP indicators with explicit source provenance."
      />
      <NoticeBanner
        title="Analytical Boundary"
        message="Shared digital indicators represent investigative leads only and never prove that two cases belong to the same individual."
      />
      {error && <ErrorBanner message={error} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search node..."
              className="bg-[#F5F6F7] border border-[#E2E6EA] rounded-md pl-8 pr-2.5 py-1.5 text-[12px] text-[#202C39] w-44"
            />
          </div>
          <select
            aria-label="Filter graph by case"
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[12px] text-[#202C39]"
          >
            <option value="all">All Authorized Cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>{c.caseNumber}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 text-[12px] text-[#202C39] cursor-pointer">
            <input
              type="checkbox"
              checked={hideUnverified}
              onChange={(e) => setHideUnverified(e.target.checked)}
              className="accent-[#2865A6]"
            />
            <span>Approved links only</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#64748B]">
          <span>Case (Navy)</span>
          <span>Domain (Blue)</span>
          <span>UPI (Green)</span>
          <span>IP (Red)</span>
          <span className="font-mono text-[#202C39]">{rfNodes.length} nodes · {rfEdges.length} edges</span>
        </div>
      </div>

      {loading ? (
        <LoadingRows count={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-3 h-[560px] rounded-md border border-[#E2E6EA] overflow-hidden bg-white sentrix-flow">
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              fitView
              onNodeClick={(_, node) => {
                setSelectedNode(nodesData.find((n) => n.id === node.id) ?? null);
                setSelectedEdge(null);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdge(edgesData.find((e) => e.id === edge.id) ?? null);
                setSelectedNode(null);
              }}
            >
              <Background color="#E2E6EA" gap={20} size={1} />
              <Controls />
              <MiniMap nodeColor="#2865A6" maskColor="rgba(245, 246, 247, 0.72)" />
            </ReactFlow>
          </div>

          <aside className="bg-white border border-[#E2E6EA] rounded-md p-4 space-y-4">
            <h3 className="text-[13px] font-semibold text-[#202C39]">Source &amp; Provenance</h3>
            {selectedEdge ? (
              <div className="space-y-3 text-[12px]">
                <div>
                  <div className="text-[#64748B]">Relationship</div>
                  <div className="font-semibold text-[#202C39] mt-0.5">{humanizeLabel(selectedEdge.relationshipType)}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Indicator</div>
                  <div className="font-mono text-[#2865A6] break-all mt-0.5">{selectedEdge.sourceIndicator}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Discovery Method</div>
                  <div className="text-[#202C39] mt-0.5">{selectedEdge.discoveryMethod}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Review Status</div>
                  <div className="mt-1"><StatusText value={selectedEdge.reviewStatus} /></div>
                </div>
                <div>
                  <div className="text-[#64748B]">Explanation</div>
                  <p className="text-[#202C39] mt-0.5 leading-relaxed">{selectedEdge.explanation}</p>
                </div>
                <div>
                  <div className="text-[#64748B]">Supporting Evidence</div>
                  <div className="font-mono text-[#49836C] mt-0.5">
                    {selectedEdge.supportingEvidenceIds.length > 0 ? selectedEdge.supportingEvidenceIds.join(', ') : 'Complaint intake'}
                  </div>
                </div>
              </div>
            ) : selectedNode ? (
              <div className="space-y-3 text-[12px]">
                <div>
                  <div className="text-[#64748B]">Type</div>
                  <div className="font-semibold text-[#202C39] uppercase mt-0.5">{selectedNode.type}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Normalized Value</div>
                  <div className="font-mono text-[#2865A6] break-all mt-0.5">{selectedNode.normalizedValue}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Authorized Cases ({selectedNode.caseIds.length})</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {selectedNode.caseIds.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onOpenCase(cid)}
                        className="font-mono text-[#2865A6] hover:underline cursor-pointer"
                      >
                        {cid}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[12px] text-[#64748B] leading-relaxed">
                Select any node or connecting line to inspect its source evidence, discovery method, and human review status.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
