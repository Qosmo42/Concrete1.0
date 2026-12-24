import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  FileCode2,
  FileDiff,
  FolderOpen,
  FolderPlus,
  GitBranch,
  History,
  Info,
  Layers,
  OctagonAlert,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import {
  describeAiAccess,
  describeBackgroundWork,
  describeSpend,
  formatSnapshotAge,
  formatUsd,
  SPENDING_POLICY_NOTE,
  type Tone,
} from '../projectState';
import type {
  ArtifactSummaryRecord,
  CrossProjectPendingDecisionItem,
  GlobalHoldRecord,
  HumanDecisionRecord,
  ProjectOverviewResponse,
  RegisteredProjectItem,
  ReviewsResponse,
  TaskRecord,
  VerificationRecord,
  WorkerStatusResponse,
} from '../orchestratorTypes';
import { ARCHITECT, GUIDE } from '../roleNames';

export function ProjectMark({ label, index = 0 }: { label: string; index?: number }) {
  return (
    <span className={`desk-mark tone-${index % 3}`} aria-hidden="true">
      {Array.from(label.trim())[0]?.toLocaleUpperCase() || 'P'}
    </span>
  );
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function taskStatusPresentation(status: string, assignedRole?: string): {
  label: string;
  tone: 'completed' | 'waiting' | 'active' | 'blocked' | 'idle';
  badgeCls: string;
} {
  const s = status.toUpperCase();
  if (s === 'COMPLETED' || s === 'COMPLETED_VERIFIED') {
    return { label: 'Completed', tone: 'completed', badgeCls: 'badge-green' };
  }
  if (s === 'WAITING_FOR_HUMAN') {
    return { label: 'Waiting for input', tone: 'waiting', badgeCls: 'badge-amber' };
  }
  if (s === 'AWAITING_HUMAN_APPROVAL') {
    return { label: 'Needs approval', tone: 'waiting', badgeCls: 'badge-amber' };
  }
  if (s === 'IN_PROGRESS' || s === 'NEEDS_CORRECTION') {
    return { label: 'In progress', tone: 'active', badgeCls: 'badge-blue' };
  }
  if (s === 'AWAITING_VERIFICATION') {
    return { label: 'Reviewing', tone: 'active', badgeCls: 'badge-blue' };
  }
  if (s === 'ROLE_UNAVAILABLE_BLOCKED' && String(assignedRole || '').toLowerCase() === 'sol') {
    return { label: `${ARCHITECT} unavailable`, tone: 'blocked', badgeCls: 'badge-red' };
  }
  if (s === 'PAUSED' || s === 'USAGE_LIMITED_PAUSED' || s === 'EXTERNAL_AGENT_UNAVAILABLE_PAUSED') {
    return { label: 'Paused', tone: 'waiting', badgeCls: 'badge-amber' };
  }
  if (s.includes('BLOCKED') || s.includes('FAILED') || s.includes('HOLD') || s === 'SAFE_STOPPED') {
    return { label: 'Blocked', tone: 'blocked', badgeCls: 'badge-red' };
  }
  if (s === 'SUPERSEDED') {
    return { label: 'Superseded', tone: 'idle', badgeCls: 'badge-slate' };
  }
  return { label: 'Queued', tone: 'idle', badgeCls: 'badge-slate' };
}

const decisionKindLabel = (item: CrossProjectPendingDecisionItem) =>
  item.item_kind === 'GLOBAL_HOLD'
    ? 'Project hold'
    : item.item_kind === 'CLARIFICATION'
    ? 'Clarification'
    : 'Approval';

const actorDisplay = (actor: string) =>
  (
    {
      sol: ARCHITECT,
      luna: GUIDE,
      codex: 'Codex',
      claude_code: 'Claude Code',
      worker: 'Background worker',
      local_owner: 'You',
    }[actor.toLowerCase()] || actor.replace(/_/g, ' ')
  );

// ============================================================================
// CENTER ENGINEERING WORKSPACE — OVERVIEW / FILES / CHECKS / ACTIVITY
// ============================================================================

interface ProjectsDirectoryDeskProps {
  projects: RegisteredProjectItem[];
  selectedProjectId: string | null;
  stateRoot: string;
  loading: boolean;
  openingFolder: boolean;
  error: string | null;
  onOpenProject: (id: string) => void;
  onOpenFolder: () => void;
  onCreateProject: () => void;
  onRegister: () => void;
  onRefresh: () => void;
}

export const ProjectsDirectoryDesk: React.FC<ProjectsDirectoryDeskProps> = ({
  projects,
  selectedProjectId,
  stateRoot,
  loading,
  openingFolder,
  error,
  onOpenProject,
  onOpenFolder,
  onCreateProject,
  onRegister,
  onRefresh,
}) => {
  return (
    <div className="ls-workspace-body" style={{ paddingTop: '18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 'var(--fs-lg)', fontWeight: 650, color: 'var(--text-primary)' }}>Registered Projects</h2>
          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: '2px' }}>
            Local folders open strictly read-only. Nothing on disk is scanned automatically.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenFolder} disabled={openingFolder}>
            <FolderOpen size={14} aria-hidden="true" />
            <span>{openingFolder ? 'Opening folder picker…' : 'Open Folder'}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCreateProject}>
            <FolderPlus size={14} aria-hidden="true" />
            <span>New Project</span>
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRegister}>
            <Terminal size={13} aria-hidden="true" />
            <span>CLI</span>
          </button>
          <button type="button" className="btn btn-icon" onClick={onRefresh} title="Refresh projects" aria-label="Refresh projects">
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{error}</span>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="ls-panel" style={{ padding: '24px 20px', gap: '14px' }}>
          <div style={{ fontSize: 'var(--fs-body)', fontWeight: 620, color: 'var(--text-primary)' }}>
            {loading ? 'Loading registered projects…' : 'No projects registered yet'}
          </div>
          <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55, maxWidth: '58ch' }}>
            Choose a local folder with your system&apos;s folder picker (starts strictly read-only) or create a clean isolated sandbox inside your state folder.
          </p>
          {!loading && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={onOpenFolder} disabled={openingFolder}>
                <FolderOpen size={15} aria-hidden="true" />
                <span>Open Folder</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={onCreateProject}>
                <Plus size={15} aria-hidden="true" />
                <span>New Project</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {projects.map((p, index) => {
            const isSelected = p.project_id === selectedProjectId;
            const total = p.tasks_total ?? 0;
            const done = p.tasks_completed ?? 0;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const isIsolated = Boolean(stateRoot && p.workspace_path.startsWith(`${stateRoot}/`));
            const hasAttention = Boolean(p.active_hold_id) || (p.pending_decisions_count || 0) > 0;
            return (
              <section
                key={p.project_id}
                className="ls-panel"
                style={{
                  borderColor: p.active_hold_id
                    ? 'var(--accent-red-border)'
                    : isSelected
                    ? 'var(--accent-border)'
                    : 'var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 260px' }}>
                    <ProjectMark label={p.label} index={index} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 'var(--fs-body-sm)', color: 'var(--text-primary)' }}>{p.label}</strong>
                        {isSelected && <span className="badge badge-blue">Current</span>}
                        {p.active_hold_id && <span className="badge badge-red">Global Hold</span>}
                        {!p.active_hold_id && (p.pending_decisions_count || 0) > 0 && (
                          <span className="badge badge-amber">{p.pending_decisions_count} waiting</span>
                        )}
                      </div>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {p.read_only_workspace ? 'Read-only' : 'Scoped writes'} ·{' '}
                        {p.live_conversation_enabled ? 'Live AI active' : 'Local mode'}
                        {p.worker_running && ' · Worker running'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`btn btn-sm ${hasAttention ? 'btn-amber' : isSelected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => onOpenProject(p.project_id)}
                  >
                    <span>{hasAttention ? 'Review' : 'Open'}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>

                {total > 0 && (
                  <div className="ls-progress-row">
                    <div className="ls-progress-track">
                      <div className={`ls-progress-fill ${done === total ? 'complete' : ''}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="ls-progress-label">
                      {done}/{total} tasks ({pct}%)
                    </span>
                  </div>
                )}

                <details className="tech-details">
                  <summary>
                    <ChevronRight size={12} aria-hidden="true" />
                    <span>{isIsolated ? 'Isolated sandbox' : 'Local folder'} · Paths &amp; state details</span>
                  </summary>
                  <div className="tech-details-body">
                    <div className="tech-kv">
                      <span className="tech-kv-k">Project ID</span>
                      <span className="tech-kv-v">{p.project_id}</span>
                    </div>
                    <div className="tech-kv">
                      <span className="tech-kv-k">Workspace path</span>
                      <span className="tech-kv-v">{p.workspace_path}</span>
                    </div>
                    <div className="tech-kv">
                      <span className="tech-kv-k">Database</span>
                      <span className="tech-kv-v">{p.db_path}</span>
                    </div>
                  </div>
                </details>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// DECISIONS QUEUE VIEW (LEFT NAV -> DECISIONS)
// ============================================================================

export function DecisionsDesk({
  items,
  onReview,
  onRefresh,
  loading,
}: {
  items: CrossProjectPendingDecisionItem[] | null;
  onReview: (item: CrossProjectPendingDecisionItem) => void;
  onRefresh: () => void;
  loading: boolean;
}) {
  return (
    <section className="ls-workspace-body" style={{ paddingTop: '18px' }} aria-labelledby="decisions-title">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h2 id="decisions-title" style={{ fontSize: 'var(--fs-lg)', fontWeight: 650, color: 'var(--text-primary)' }}>
            Pending Decisions
          </h2>
          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: '2px' }}>
            Clarifications, privileged approvals, and holds requiring owner input across all projects.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
          <RefreshCw size={13} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }} data-testid="cross-project-decisions-section">
        {items && items.length > 0 ? (
          items.map((item) => {
            const isHold = item.item_kind === 'GLOBAL_HOLD';
            const isClarif = item.item_kind === 'CLARIFICATION';
            return (
              <div key={item.item_id} className={`ls-decision-item ${isHold ? 'hold' : isClarif ? 'clarif' : 'approval'}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 280px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', fontSize: 'var(--fs-xs)' }}>
                    {isHold ? (
                      <ShieldAlert size={14} color="var(--accent-red)" aria-hidden="true" />
                    ) : isClarif ? (
                      <Info size={14} color="var(--accent-primary)" aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={14} color="var(--accent-amber)" aria-hidden="true" />
                    )}
                    <strong style={{ color: 'var(--text-primary)' }}>{item.project_label}</strong>
                    <span style={{ color: 'var(--text-faint)' }}>·</span>
                    <span className={`badge ${isHold ? 'badge-red' : isClarif ? 'badge-blue' : 'badge-amber'}`}>
                      {decisionKindLabel(item)}
                    </span>
                    {item.parked_over_5m && (
                      <span className="badge badge-amber">
                        <Clock size={10} aria-hidden="true" />
                        <span>Parked &gt;5 min</span>
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {item.title}
                  </div>
                  <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.48 }} className="break-anywhere">
                    {item.summary}
                  </p>
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${isHold ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => onReview(item)}
                >
                  <span>Review in {ARCHITECT} chat</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            );
          })
        ) : (
          <div className="ls-panel">
            <p className="desk-empty">
              {loading
                ? 'Loading decision queue…'
                : items === null
                ? 'Decision queue unavailable. Click Refresh to try again.'
                : 'No decisions waiting across projects. Ordinary work continues autonomously.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export type ProjectDetailsTab = 'context' | 'tasks' | 'files' | 'activity';

interface ProjectDetailsPanelProps {
  project: RegisteredProjectItem;
  overview: ProjectOverviewResponse | null;
  tasks: TaskRecord[];
  artifacts: ArtifactSummaryRecord[];
  verifications: VerificationRecord[];
  decisions: HumanDecisionRecord[];
  holds: GlobalHoldRecord[];
  reviews: ReviewsResponse | null;
  worker: WorkerStatusResponse | null;
  loading: boolean;
  activeTab: ProjectDetailsTab;
  onSelectTab: (tab: ProjectDetailsTab) => void;
  onClose: () => void;
  onInspectTask: (taskId?: string, artifactId?: string) => void;
  onOpenFullTasks: () => void;
  onOpenControls: (section?: 'execution' | 'budget' | 'audit') => void;
  onOpenDecisions: () => void;
  onWorkerAction: (action: 'start' | 'pause' | 'resume' | 'stop') => void;
  workerBusy: boolean;
  onTriggerStopHold: () => void;
}

const toneBadge: Record<Tone, string> = {
  active: 'badge-green',
  success: 'badge-green',
  waiting: 'badge-amber',
  paused: 'badge-amber',
  danger: 'badge-red',
  idle: 'badge-slate',
};

export const ProjectDetailsPanel: React.FC<ProjectDetailsPanelProps> = ({
  project,
  overview,
  tasks,
  artifacts,
  verifications,
  decisions,
  holds,
  reviews,
  worker,
  loading,
  activeTab,
  onSelectTab,
  onClose,
  onInspectTask,
  onOpenFullTasks,
  onOpenControls,
  onOpenDecisions,
  onWorkerAction,
  workerBusy,
  onTriggerStopHold,
}) => {
  const counts = overview?.task_counts;
  const totalTasks = counts?.total ?? tasks.length;
  const completedTasks = counts?.completed ?? tasks.filter((t) => t.status.toUpperCase() === 'COMPLETED').length;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const accessView = describeAiAccess(overview?.latest_policy_status);
  const spendView = describeSpend(overview);
  const openDecisions = decisions.filter((d) => d.status === 'PENDING');
  const activeHold = holds.find((h) => h.status !== 'AUTHORIZED_TO_RESUME') || overview?.active_global_hold || null;
  const waitingHandoffs = worker?.pending_handoffs?.length ?? 0;
  const recentActivity = overview?.recent_activity ?? [];
  const continuity = overview?.continuity ?? null;
  const hasScopedContract = overview?.has_verification_contract ?? true;
  const workView = describeBackgroundWork(worker ?? overview?.worker ?? null, activeHold);
  const passedChecks = verifications.filter((v) => v.passed).length;
  const failedChecks = verifications.length - passedChecks;

  const scopedFiles = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ path: string; taskId: string; taskTitle: string }> = [];
    for (const t of tasks) {
      for (const sp of t.scope_paths || []) {
        if (!seen.has(sp)) {
          seen.add(sp);
          out.push({ path: sp, taskId: t.task_id, taskTitle: t.title });
        }
      }
    }
    return out;
  }, [tasks]);

  return (
    <aside className="ls-details-drawer" aria-label="Project details panel" data-testid="project-details-panel">
      <header className="ls-details-header">
        <div className="ls-details-header-title">
          <Layers size={14} color="var(--accent-primary)" aria-hidden="true" />
          <span>Project Details</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '2px 7px', fontSize: 'var(--fs-xs)' }}
            onClick={() => onOpenControls('execution')}
            title="Open full Project Controls"
          >
            <SlidersHorizontal size={12} aria-hidden="true" />
            <span>Controls</span>
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Collapse project details"
            title="Collapse project details"
            data-testid="close-project-details-btn"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div
        className="ls-details-tabs"
        role="tablist"
        aria-label="Project details sections"
        onKeyDown={(e) => {
          const order: ProjectDetailsTab[] = ['context', 'tasks', 'files', 'activity'];
          const idx = order.indexOf(activeTab);
          let next: ProjectDetailsTab | null = null;
          if (e.key === 'ArrowRight') next = order[(idx + 1) % order.length];
          else if (e.key === 'ArrowLeft') next = order[(idx - 1 + order.length) % order.length];
          else if (e.key === 'Home') next = order[0];
          else if (e.key === 'End') next = order[order.length - 1];
          if (next) {
            e.preventDefault();
            onSelectTab(next);
            requestAnimationFrame(() => document.getElementById(`details-tab-${next}`)?.focus());
          }
        }}
      >
        {(
          [
            { id: 'context', label: 'Overview' },
            { id: 'tasks', label: 'Tasks', count: tasks.length },
            { id: 'files', label: 'Files & Checks', count: artifacts.length + verifications.length },
            { id: 'activity', label: 'Activity', count: recentActivity.length },
          ] as Array<{ id: ProjectDetailsTab; label: string; count?: number }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`details-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls="details-tabpanel"
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`ls-details-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
            data-testid={`details-tab-${tab.id}`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 && (
              <span className="ls-details-tab-count">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      <div
        className="ls-details-scroll"
        id="details-tabpanel"
        role="tabpanel"
        aria-labelledby={`details-tab-${activeTab}`}
      >
        {loading && !overview ? (
          <div className="ls-details-muted">Loading project details…</div>
        ) : activeTab === 'context' ? (
          <>
            {/* Project Context */}
            <section className="ls-details-section" aria-label="Project context">
              <div className="ls-details-section-head">
                <span className="section-label">Project Context</span>
                <span className={`badge ${project.read_only_workspace ? 'badge-slate' : 'badge-blue'}`}>
                  {project.read_only_workspace ? 'Read-only' : 'Scoped writes'}
                </span>
              </div>
              <div className="ls-details-project-name">{project.label}</div>
              {overview?.project.objective && (
                <p className="ls-details-copy">{overview.project.objective}</p>
              )}
              <div className="ls-details-path mono break-anywhere" title={project.workspace_path}>
                {project.workspace_path}
              </div>
              {!hasScopedContract && (
                <p className="ls-details-note">
                  No <code className="mono">verification_contract.json</code> — read-only inspection, chat, and planning only.
                </p>
              )}
            </section>

            {/* Status: background work, AI access and project hold are separate dimensions.
                None of them is the same as "Stop generation" in the composer. */}
            <section className="ls-details-section" aria-label="Project status" data-testid="details-worker-section">
              <div className="ls-details-section-head">
                <span className="section-label">Status</span>
                <button type="button" className="ls-panel-link" onClick={() => onOpenControls('execution')}>
                  <span>All controls</span>
                  <ArrowRight size={11} aria-hidden="true" />
                </button>
              </div>

              <div className="ls-status-row">
                <div className="ls-status-row-head">
                  <span className="ls-status-row-name">Background work</span>
                  <span className={`badge ${toneBadge[workView.tone]}`}>{workView.label}</span>
                </div>
                <p className="ls-details-note">{workView.detail}</p>
                <div className="ls-details-actions-row">
                  {workView.canStart && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={workerBusy || !accessView.chatAvailable}
                      title={accessView.chatAvailable ? 'Start the background worker for this project' : accessView.detail}
                      onClick={() => onWorkerAction('start')}
                      data-testid="details-start-worker-btn"
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>Start</span>
                    </button>
                  )}
                  {workView.canResume && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={workerBusy}
                      onClick={() => onWorkerAction('resume')}
                      data-testid="details-resume-worker-btn"
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>Resume</span>
                    </button>
                  )}
                  {workView.canPause && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={workerBusy}
                      title="Pause at the next safe point. Checkpoints are kept and chat stays available."
                      onClick={() => onWorkerAction('pause')}
                      data-testid="details-pause-worker-btn"
                    >
                      <Pause size={12} aria-hidden="true" />
                      <span>Pause</span>
                    </button>
                  )}
                  {workView.canStop && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={workerBusy}
                      title={`Stop the background worker. Chat with ${GUIDE} and ${ARCHITECT} stays available.`}
                      onClick={() => onWorkerAction('stop')}
                      data-testid="details-stop-worker-btn"
                    >
                      <Square size={11} aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="ls-status-row">
                <div className="ls-status-row-head">
                  <span className="ls-status-row-name">AI access</span>
                  <span className={`badge ${toneBadge[accessView.tone]}`}>
                    {accessView.state === 'active' ? 'Active' : accessView.state === 'suspended' ? 'Suspended' : 'Revoked'}
                  </span>
                </div>
                {accessView.state !== 'active' && <p className="ls-details-note">{accessView.detail}</p>}
              </div>

              <div className="ls-status-row">
                <div className="ls-status-row-head">
                  <span className="ls-status-row-name">Project hold</span>
                  {activeHold ? (
                    <span className="badge badge-red">{activeHold.status === 'HOLD_REQUESTED' ? 'Stopping…' : 'On hold'}</span>
                  ) : (
                    <span className="badge badge-slate">None</span>
                  )}
                </div>
                <div className="ls-details-actions-row">
                  {activeHold ? (
                    <button type="button" className="ls-panel-link" onClick={onOpenDecisions}>
                      <span>Review and release</span>
                      <ArrowRight size={11} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={onTriggerStopHold}
                      data-testid="workspace-stop-hold-btn"
                      title={`Stop scheduling new work across the whole project until you release the hold. ${ARCHITECT} re-plans first; chat stays available.`}
                    >
                      <OctagonAlert size={12} aria-hidden="true" />
                      <span>Put project on hold…</span>
                    </button>
                  )}
                </div>
              </div>

              {(waitingHandoffs > 0 || openDecisions.length > 0) && (
                <div className="ls-details-kv">
                  <span>Waiting for you</span>
                  <button type="button" className="ls-panel-link" onClick={onOpenDecisions}>
                    <span>
                      {openDecisions.length} decision{openDecisions.length === 1 ? '' : 's'}
                      {waitingHandoffs > 0 ? ` · ${waitingHandoffs} handoff${waitingHandoffs === 1 ? '' : 's'}` : ''}
                    </span>
                  </button>
                </div>
              )}
            </section>

            {/* Spending: visibility, records and reconciliation (no local caps — 7 Dec owner decision). */}
            <section className="ls-details-section" aria-label="Spending" data-testid="inspector-usage-card">
              <div className="ls-details-section-head">
                <span className="section-label">Spending</span>
                <button type="button" className="ls-panel-link" onClick={() => onOpenControls('budget')}>
                  <span>Records</span>
                  <ArrowRight size={11} aria-hidden="true" />
                </button>
              </div>
              <div className="ls-spend-hero">
                <div className="ls-spend-figure">
                  <strong>{formatUsd(spendView.projectMicro, { precise: true })}</strong>
                  <span>
                    spent on this project · {spendView.calls} paid call{spendView.calls === 1 ? '' : 's'}
                  </span>
                </div>
                <div
                  className="ls-spend-figure"
                  title="Read from local preflight evidence; refreshed by a free metadata check, never by a paid call."
                >
                  <strong>
                    {spendView.balanceMicro != null ? formatUsd(spendView.balanceMicro, { precise: true }) : '—'}
                  </strong>
                  <span>
                    {spendView.balanceMicro != null
                      ? `Provider balance · ${formatSnapshotAge(spendView.balance?.observed_at_utc)}`
                      : 'Provider balance not reported'}
                  </span>
                </div>
              </div>
              {spendView.unconfirmedCharges > 0 ? (
                <div className="ls-details-alert-inline">
                  <AlertTriangle size={12} aria-hidden="true" />
                  <span>
                    {spendView.unconfirmedCharges} charge{spendView.unconfirmedCharges > 1 ? 's' : ''} not yet confirmed by the
                    provider
                  </span>
                  <button type="button" className="ls-panel-link" onClick={() => onOpenControls('audit')}>
                    Inspect
                  </button>
                </div>
              ) : (
                <div className="ls-details-kv">
                  <span>Reconciliation</span>
                  <span style={{ color: 'var(--accent-green-ink)' }}>All charges confirmed</span>
                </div>
              )}
              <p className="ls-details-note">{SPENDING_POLICY_NOTE}</p>
            </section>

            {/* Project Continuity (only shown when real history exists) */}
            {continuity && (continuity.completed_tasks.length > 0 || continuity.approved_decisions.length > 0 || continuity.constraints.length > 0) && (
              <section className="ls-details-section" aria-label="Project continuity" data-testid="inspector-continuity-section">
                <div className="ls-details-section-head">
                  <span className="section-label">
                    <History size={11} style={{ marginRight: '4px', verticalAlign: '-1px' }} aria-hidden="true" />
                    Continuity
                  </span>
                  <span className="ls-details-muted">{continuity.conversations_count} chats</span>
                </div>
                {continuity.completed_tasks.length > 0 && (
                  <p className="ls-details-copy">
                    <strong>Completed ({continuity.completed_tasks.length}):</strong>{' '}
                    {continuity.completed_tasks.slice(-3).map((t) => `${t.task_id} ${t.title}`).join(' · ')}
                  </p>
                )}
                {continuity.approved_decisions.length > 0 && (
                  <p className="ls-details-copy">
                    <strong>Decisions ({continuity.approved_decisions.length}):</strong>{' '}
                    {continuity.approved_decisions.slice(-2).map((d) => d.decision_note || d.summary).join(' · ')}
                  </p>
                )}
                {continuity.constraints.length > 0 && (
                  <p className="ls-details-note">
                    Constraints: {continuity.constraints.slice(0, 3).join(' · ')}
                  </p>
                )}
              </section>
            )}
          </>
        ) : activeTab === 'tasks' ? (
          <section className="ls-details-section" aria-label="Tasks and dependency graph">
            <div className="ls-details-section-head">
              <span className="section-label">Tasks ({completedTasks}/{totalTasks})</span>
              <button type="button" className="ls-panel-link" onClick={onOpenFullTasks}>
                <GitBranch size={12} aria-hidden="true" />
                <span>Open Graph</span>
              </button>
            </div>
            {totalTasks > 0 && (
              <div className="ls-progress-row" style={{ marginBottom: '6px' }}>
                <div className="ls-progress-track">
                  <div className={`ls-progress-fill ${completedTasks === totalTasks ? 'complete' : ''}`} style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }} />
                </div>
                <span className="ls-progress-label">{progressPct}%</span>
              </div>
            )}
            {tasks.length === 0 ? (
              <p className="ls-details-muted">No tasks planned yet.</p>
            ) : (
              <div className="ls-task-list">
                {tasks.map((t) => {
                  const st = taskStatusPresentation(t.status, t.assigned_role);
                  return (
                    <button
                      key={t.task_id}
                      type="button"
                      className={`ls-task-row ${st.tone === 'waiting' ? 'waiting' : st.tone === 'blocked' ? 'blocked' : ''}`}
                      onClick={() => onInspectTask(t.task_id)}
                    >
                      <span className="ls-task-id">{t.task_id}</span>
                      <span className="ls-task-copy">
                        <span className="ls-task-title">{t.title}</span>
                      </span>
                      <span className={`badge ${st.badgeCls}`}>{st.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'files' ? (
          <>
            <section className="ls-details-section" aria-label="Verification checks">
              <div className="ls-details-section-head">
                <span className="section-label">Verification Checks</span>
                {verifications.length > 0 && (
                  <span className="ls-details-muted">{passedChecks} passed · {failedChecks} failed</span>
                )}
              </div>
              {verifications.length === 0 ? (
                <p className="ls-details-muted">No verification checks recorded yet.</p>
              ) : (
                <div className="ls-task-list">
                  {[...verifications].reverse().slice(0, 8).map((v) => (
                    <button
                      key={v.verification_id}
                      type="button"
                      className={`ls-task-row ${!v.passed ? 'blocked' : ''}`}
                      onClick={() => onInspectTask(v.task_id)}
                    >
                      {v.passed ? (
                        <CheckCircle2 size={14} color="var(--accent-green)" aria-hidden="true" />
                      ) : (
                        <XCircle size={14} color="var(--accent-red)" aria-hidden="true" />
                      )}
                      <span className="ls-task-id">{v.task_id}</span>
                      <span className="ls-task-copy">
                        <span className="ls-task-title">{v.passed ? 'Passed' : v.blockers[0] || 'Failed'}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="ls-details-section" aria-label="Changes and files">
              <div className="ls-details-section-head">
                <span className="section-label">Changes &amp; Files</span>
                <button type="button" className="ls-panel-link" onClick={onOpenFullTasks}>
                  <span>Full Diffs</span>
                  <ArrowRight size={11} aria-hidden="true" />
                </button>
              </div>
              {artifacts.length === 0 && scopedFiles.length === 0 ? (
                <p className="ls-details-muted">No file changes or scoped paths yet.</p>
              ) : (
                <div className="ls-task-list">
                  {artifacts.slice(0, 8).map((art) => (
                    <button
                      key={art.artifact_id}
                      type="button"
                      className="ls-task-row"
                      onClick={() => onInspectTask(art.task_id ?? undefined, art.artifact_id)}
                    >
                      <FileDiff size={14} color="var(--accent-primary)" aria-hidden="true" />
                      <span className="ls-task-copy">
                        <span className="ls-task-title">{art.decision_summary || art.turn_type}</span>
                        <span className="ls-task-desc mono">{art.task_id || art.role} · {formatShortTime(art.created_at_utc)}</span>
                      </span>
                    </button>
                  ))}
                  {scopedFiles.slice(0, 8).map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      className="ls-task-row"
                      onClick={() => onInspectTask(f.taskId)}
                    >
                      <FileCode2 size={13} color="var(--text-muted)" aria-hidden="true" />
                      <span className="ls-task-copy">
                        <span className="ls-task-title mono">{f.path}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="ls-details-section" aria-label="Recent project activity">
            <div className="ls-details-section-head">
              <span className="section-label">Recent Activity</span>
              <span className="ls-details-muted">{recentActivity.length}</span>
            </div>
            {recentActivity.length === 0 && !(reviews?.external_agent_runs?.length) ? (
              <p className="ls-details-muted">No activity recorded yet.</p>
            ) : (
              <div className="ls-task-list">
                {recentActivity.slice(0, 15).map((ev) => (
                  <div
                    key={ev.id}
                    className={`ls-task-row ${ev.status === 'danger' ? 'blocked' : ev.status === 'warning' ? 'waiting' : ''}`}
                    style={{ cursor: ev.task_id ? 'pointer' : 'default' }}
                    onClick={ev.task_id ? () => onInspectTask(ev.task_id!) : undefined}
                  >
                    <span className="ls-task-id">{actorDisplay(ev.actor)}</span>
                    <span className="ls-task-copy">
                      <span className="ls-task-title">{ev.title}</span>
                      {ev.detail && <span className="ls-task-desc">{ev.detail}</span>}
                    </span>
                    <span className="ls-task-status mono">{formatShortTime(ev.timestamp_utc)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  );
};


// ============================================================================
// DIALOG COMPONENT (SWITCH PROJECT / COMMAND PALETTE / SETTINGS)
// ============================================================================

export function DeskDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    node?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="desk-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="desk-dialog-inner">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="btn btn-icon" type="button" onClick={onClose} aria-label="Close dialog">
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
