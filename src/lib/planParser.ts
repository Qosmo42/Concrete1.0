import type { PlanNode } from '@/types/domain';

export interface RawPgPlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Alias'?: string;
  'Plan Rows'?: number;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  'Actual Total Time'?: number;
  'Shared Hit Blocks'?: number;
  'Shared Read Blocks'?: number;
  'Heap Fetches'?: number;
  'Rows Removed by Filter'?: number;
  'Sort Space Type'?: string;
  'Sort Method'?: string;
  'Hash Batches'?: number;
  'Parallel Aware'?: boolean;
  Plans?: RawPgPlanNode[];
}

export interface RawPgExplainRoot {
  Plan: RawPgPlanNode;
  'Planning Time'?: number;
  'Execution Time'?: number;
}

export interface ParsedPgExplain {
  executionTimeMs: number;
  planningTimeMs?: number;
  nodes: PlanNode[];
  primaryBottleneck: string;
  pagesOrRowsSummary: string;
  totalSharedHit: number;
  totalSharedRead: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractExplainRoot(input: unknown): RawPgExplainRoot {
  const parsed: unknown =
    typeof input === 'string' ? JSON.parse(input) : input;

  const candidate = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!isObject(candidate) || !isObject(candidate.Plan)) {
    throw new Error('Invalid PostgreSQL EXPLAIN JSON: missing root Plan node');
  }
  if (typeof candidate.Plan['Node Type'] !== 'string') {
    throw new Error('Invalid PostgreSQL EXPLAIN JSON: missing Node Type');
  }
  return candidate as unknown as RawPgExplainRoot;
}

function buildBadges(raw: RawPgPlanNode, estimatedRows: number, actualRows: number): string[] {
  const badges: string[] = [];
  const nodeType = raw['Node Type'];
  const loops = raw['Actual Loops'] ?? 1;

  if (nodeType === 'Seq Scan') {
    badges.push('Seq Scan');
  }
  if (raw['Sort Space Type'] === 'Disk') {
    badges.push('Disk Sort');
  } else if (nodeType === 'Sort' && raw['Sort Method']) {
    badges.push(raw['Sort Method']);
  }
  if ((raw['Hash Batches'] ?? 1) > 1) {
    badges.push(`Hash Spill (${raw['Hash Batches']} batches)`);
  }
  if ((raw['Shared Read Blocks'] ?? 0) > 0) {
    badges.push('Disk Read');
  }
  if ((raw['Heap Fetches'] ?? 0) > 0) {
    badges.push(`Heap Fetches: ${raw['Heap Fetches']}`);
  }
  if ((raw['Rows Removed by Filter'] ?? 0) > 0) {
    badges.push(`Filtered: ${raw['Rows Removed by Filter']?.toLocaleString()}`);
  }
  if (loops > 1) {
    badges.push(`Loops ×${loops}`);
  }
  if (raw['Parallel Aware']) {
    badges.push('Parallel');
  }

  const maxRows = Math.max(estimatedRows, actualRows);
  const minRows = Math.max(1, Math.min(estimatedRows, actualRows));
  if (maxRows >= 100 && maxRows / minRows >= 10) {
    badges.push('Row Misestimate');
  }

  return badges;
}

function normalizeNode(
  raw: RawPgPlanNode,
  path: string,
  rootTotalMs: number,
): PlanNode {
  const loops = raw['Actual Loops'] ?? 1;
  const actualTimeMs = round2((raw['Actual Total Time'] ?? 0) * loops);
  const children = (raw.Plans ?? []).map((child, idx) =>
    normalizeNode(child, `${path}.${idx}`, rootTotalMs),
  );

  const childrenTotalMs = children.reduce(
    (sum, child) => sum + child.actualTimeMs,
    0,
  );
  const selfTimeMs = round2(Math.max(0, actualTimeMs - childrenTotalMs));
  const denominator = rootTotalMs > 0 ? rootTotalMs : 1;
  const pctOfTotal = round1(Math.min(100, (selfTimeMs / denominator) * 100));

  const estimatedRows = Math.round(raw['Plan Rows'] ?? 0);
  const actualRows = Math.round((raw['Actual Rows'] ?? 0) * loops);

  const node: PlanNode = {
    id: path,
    operation: raw['Node Type'],
    actualTimeMs,
    selfTimeMs,
    pctOfTotal,
    estimatedRows,
    actualRows,
    isBottleneck: false,
    badges: buildBadges(raw, estimatedRows, actualRows),
    children,
  };

  if (raw['Relation Name']) node.relation = raw['Relation Name'];
  if (raw['Index Name']) node.indexName = raw['Index Name'];
  if (typeof raw['Shared Hit Blocks'] === 'number') {
    node.buffersHit = raw['Shared Hit Blocks'];
  }
  if (typeof raw['Shared Read Blocks'] === 'number') {
    node.buffersRead = raw['Shared Read Blocks'];
  }

  return node;
}

function flattenNodes(nodes: PlanNode[]): PlanNode[] {
  const result: PlanNode[] = [];
  const visit = (node: PlanNode) => {
    result.push(node);
    for (const child of node.children) visit(child);
  };
  for (const node of nodes) visit(node);
  return result;
}

function formatBottleneckLabel(node: PlanNode): string {
  const target = node.indexName
    ? `${node.operation} (${node.indexName})`
    : node.relation
      ? `${node.operation} on ${node.relation}`
      : node.operation;
  return `${target} — ${node.selfTimeMs} ms (${node.pctOfTotal}%)`;
}

export function parsePgExplain(input: unknown): ParsedPgExplain {
  const root = extractExplainRoot(input);
  const rootPlanTime =
    (root.Plan['Actual Total Time'] ?? 0) * (root.Plan['Actual Loops'] ?? 1);
  const executionTimeMs = round2(root['Execution Time'] ?? rootPlanTime);
  const planningTimeMs =
    typeof root['Planning Time'] === 'number'
      ? round2(root['Planning Time'])
      : undefined;

  const rootTotalMs = Math.max(executionTimeMs, rootPlanTime, 0.01);
  const rootNode = normalizeNode(root.Plan, '0', rootTotalMs);
  const nodes = [rootNode];
  const flat = flattenNodes(nodes);

  let bottleneck = rootNode;
  for (const node of flat) {
    if (node.selfTimeMs > bottleneck.selfTimeMs) {
      bottleneck = node;
    }
  }
  bottleneck.isBottleneck = true;

  const totalSharedHit = rootNode.buffersHit ?? 0;
  const totalSharedRead = rootNode.buffersRead ?? 0;
  const totalBuffers = totalSharedHit + totalSharedRead;
  const pagesOrRowsSummary =
    totalBuffers > 0
      ? `${totalBuffers.toLocaleString()} pages (${totalSharedHit.toLocaleString()} hit, ${totalSharedRead.toLocaleString()} read), ${rootNode.actualRows.toLocaleString()} rows out`
      : `${rootNode.actualRows.toLocaleString()} rows out`;

  const result: ParsedPgExplain = {
    executionTimeMs,
    nodes,
    primaryBottleneck: formatBottleneckLabel(bottleneck),
    pagesOrRowsSummary,
    totalSharedHit,
    totalSharedRead,
  };
  if (planningTimeMs !== undefined) {
    result.planningTimeMs = planningTimeMs;
  }
  return result;
}
