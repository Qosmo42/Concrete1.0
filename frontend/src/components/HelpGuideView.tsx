import React, { useMemo, useState } from 'react';
import { Orb } from './Identity';
import {
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  MessageSquare,
  Search,
  Settings2,
  TerminalSquare,
  X,
} from 'lucide-react';
import {
  ProjectOverviewResponse,
  RegisteredProjectItem,
  TaskRecord,
  WorkerStatusResponse,
} from '../orchestratorTypes';
import { ARCHITECT, GUIDE } from '../roleNames';
import { DemoWalkthrough } from './DemoWalkthrough';

export type GuideNavigateTarget = 'workspace' | 'projects' | 'tasks' | 'governance' | 'archive';

interface HelpGuideViewProps {
  selectedProject: RegisteredProjectItem | null;
  overview: ProjectOverviewResponse | null;
  tasks: TaskRecord[];
  worker: WorkerStatusResponse | null;
  projectsCount: number;
  onNavigate: (tab: GuideNavigateTarget) => void;
  onStartOpenFolder: () => void;
  onOpenSetup?: () => void;
}

interface CapabilityEntry {
  id: string;
  category: 'daily' | 'execution' | 'safety' | 'recovery';
  title: string;
  whatItDoes: string;
  whenToUse: string;
  whereToFind: string;
  targetTab: GuideNavigateTarget;
  actionLabel: string;
}

const CAPABILITIES: CapabilityEntry[] = [
  {
    id: 'projects',
    category: 'daily',
    title: 'Projects & Opening Folders',
    whatItDoes: 'Opens existing folders strictly read-only via your system’s folder picker or creates isolated local sandboxes with zero automatic disk scanning.',
    whenToUse: 'Whenever you start working on a new codebase or switch between active projects.',
    whereToFind: 'Left sidebar project switcher or Projects tab',
    targetTab: 'projects',
    actionLabel: 'Open Projects',
  },
  {
    id: 'chat-continuity',
    category: 'daily',
    title: 'Conversations & Cross-Conversation Continuity',
    whatItDoes: 'Keeps durable SQLite chat threads per project while carrying your objective, completed tasks, approved decisions, and unresolved questions across new chats.',
    whenToUse: `Start a fresh chat for a new topic without losing track of what ${ARCHITECT} already finished or what you already decided.`,
    whereToFind: 'Chat view & right-hand Context panel',
    targetTab: 'workspace',
    actionLabel: 'Go to Chat',
  },
  {
    id: 'sol-planning',
    category: 'daily',
    title: `${ARCHITECT} — Engineering Intelligence`,
    whatItDoes: `${ARCHITECT} analyzes your codebase, designs architecture, generates validated task dependency plans (DAGs), reviews every result, and decides corrections or next steps.`,
    whenToUse: `Explain your goal naturally in Chat; ${ARCHITECT} handles technical reasoning and engineering decisions.`,
    whereToFind: 'Chat (warm amber S badge) & Tasks & Evidence',
    targetTab: 'workspace',
    actionLabel: `Talk to ${ARCHITECT}`,
  },
  {
    id: 'luna-bridge',
    category: 'daily',
    title: `${GUIDE} — Conversation & Coordination`,
    whatItDoes: `Talks with you, answers status, progress and decision questions directly, and hands analysis, architecture and engineering decisions to ${ARCHITECT} with the full context. Brings ${ARCHITECT}’s results back to you. ${GUIDE} never replaces ${ARCHITECT} when ${ARCHITECT} is unavailable.`,
    whenToUse: `Just chat. To go straight to ${ARCHITECT}, start your message with “${ARCHITECT},” or use the Ask ${ARCHITECT} option in the composer.`,
    whereToFind: `Chat (${GUIDE}’s replies carry the L badge; each reply says whether ${GUIDE} answered directly or handed over to ${ARCHITECT})`,
    targetTab: 'workspace',
    actionLabel: 'View in Chat',
  },
  {
    id: 'coding-agents',
    category: 'execution',
    title: 'Codex & Claude Code Execution Agents',
    whatItDoes: `Run bounded coding tasks assigned by ${ARCHITECT} strictly within approved folders and your local authenticated CLI tools; every result returns to ${ARCHITECT} for verification.`,
    whenToUse: 'When you want autonomous file edits on a non-canonical project (requires Scoped Writes + policy approval).',
    whereToFind: 'Tasks & Evidence (status) · Project Controls (enable)',
    targetTab: 'governance',
    actionLabel: 'Configure Agents',
  },
  {
    id: 'task-dag',
    category: 'execution',
    title: 'Task Dependency Graph & Stage Flow',
    whatItDoes: `Displays ${ARCHITECT}’s full task plan ordered by dependency stages, showing which tasks can run in parallel, which agent is recommended, and which tasks unlock others.`,
    whenToUse: 'Inspect the overall roadmap or click any task to check its scope and progress.',
    whereToFind: 'Tasks & Evidence tab',
    targetTab: 'tasks',
    actionLabel: 'View Task Graph',
  },
  {
    id: 'evidence-diffs',
    category: 'execution',
    title: 'Diffs, Isolated Verification & Promotion History',
    whatItDoes: `Shows proposed file diffs, isolated sandbox test checks, security verification badges, ${ARCHITECT}’s engineering review, and atomic workspace file promotions.`,
    whenToUse: 'Before approving a gated change or after autonomous work finishes to confirm nothing broke.',
    whereToFind: 'Tasks & Evidence (select any task -> View Diff)',
    targetTab: 'tasks',
    actionLabel: 'Inspect Evidence',
  },
  {
    id: 'background-worker',
    category: 'execution',
    title: 'Window-Independent Background Worker',
    whatItDoes: 'Runs authorized project steps continuously in the background; closing the Deciplain window does NOT stop authorized work, and reopening shows live truthful state.',
    whenToUse: `Turn on when you want ${ARCHITECT} and execution agents to progress through tasks while you work elsewhere.`,
    whereToFind: 'Chat orientation bar or Project Controls',
    targetTab: 'governance',
    actionLabel: 'Manage Worker',
  },
  {
    id: 'clarifications',
    category: 'safety',
    title: 'Ordinary Clarifications & 5-Minute Parking Rule',
    whatItDoes: 'Asks simple inline questions when information is missing. If unanswered after 5 minutes, that task parks automatically while independent tasks keep moving — silence is never approval.',
    whenToUse: 'Reply directly in the blue Clarification card in Chat (no extra confirmation dialog required).',
    whereToFind: 'Top of Chat & Projects cross-project inbox',
    targetTab: 'workspace',
    actionLabel: 'Check Questions',
  },
  {
    id: 'approvals',
    category: 'safety',
    title: 'Privileged Owner Approvals',
    whatItDoes: 'Pauses sensitive or contract-gated tasks (e.g., deployment or security paths) for explicit in-app owner approval cryptographically bound to the exact task revision and scope.',
    whenToUse: 'Review the amber Approval card and confirm Approve or Reject in-app (models can never self-approve).',
    whereToFind: 'Top of Chat & Projects cross-project inbox',
    targetTab: 'projects',
    actionLabel: 'View Pending Inbox',
  },
  {
    id: 'global-hold',
    category: 'recovery',
    title: `Global Rejection Hold & ${ARCHITECT}-Owned Replanning`,
    whatItDoes: `Immediately halts all autonomous work on explicit owner rejection (or clicking Stop & Hold), preserves checkpoints/evidence, forwards your explanation to ${ARCHITECT} for a revised plan, and resumes only after explicit Release Hold.`,
    whenToUse: `Whenever the overall direction or architecture is wrong and everything must stop until ${ARCHITECT} replans.`,
    whereToFind: 'Stop & Hold button in Chat composer or Project Controls',
    targetTab: 'workspace',
    actionLabel: 'Open Chat',
  },
  {
    id: 'project-permissions',
    category: 'safety',
    title: 'AI Access, Permissions & Spending',
    whatItDoes: `Decides what ${GUIDE}, ${ARCHITECT} and the coding agents may do in a project (chat, planning, review, optional scoped writes). There are no local spending caps or expiry; every paid call is recorded and reconciled, and you can see spend, and your provider's balance where it reports one, at any time.`,
    whenToUse: 'Ready automatically for chat and planning. Suspend AI access to stop all paid calls temporarily (including chat), or revoke it permanently, in Project Controls.',
    whereToFind: 'Project Controls → AI access & spending',
    targetTab: 'governance',
    actionLabel: 'Manage Permissions',
  },
  {
    id: 'scoped-writes',
    category: 'safety',
    title: 'Read-Only vs Scoped Writes Protection',
    whatItDoes: 'Every project starts read-only. On non-canonical folders you can explicitly opt into Scoped Writes bounded to verification_contract.json paths; the canonical System repo stays permanently read-only.',
    whenToUse: 'Keep read-only for safe review/planning; enable Scoped Writes only when you want verified file edits.',
    whereToFind: 'Project Controls → AI access & spending',
    targetTab: 'governance',
    actionLabel: 'Manage Access',
  },
  {
    id: 'pause-stop-revoke',
    category: 'safety',
    title: 'Pause vs Stop vs Revoke Controls',
    whatItDoes: 'PAUSED pauses autonomous steps (manual chat stays available); STOPPED stops the background worker cleanly (manual chat stays available); REVOKE immediately blocks ALL model calls for that project including chat.',
    whenToUse: 'Use Pause/Stop to control background work without losing chat; use Revoke to immediately halt all project model access.',
    whereToFind: 'Project Controls',
    targetTab: 'governance',
    actionLabel: 'Open Controls',
  },
  {
    id: 'preflight-r3',
    category: 'recovery',
    title: 'Provider Validation, Honest Diagnostics & R3 Safe-Stop',
    whatItDoes: `Automatically refreshes stale provider availability checks, distinguishes local errors from genuine provider errors, and halts affected work safely after repeated failures without silently substituting ${GUIDE} for ${ARCHITECT}.`,
    whenToUse: 'Check here if a provider outage or validation issue blocks a live dispatch.',
    whereToFind: 'Project Controls → Diagnostics',
    targetTab: 'governance',
    actionLabel: 'Check Availability',
  },
  {
    id: 'vault-notifications',
    category: 'recovery',
    title: 'Keyring Vault & Desktop Notifications',
    whatItDoes: 'Stores your provider API keys in the system keyring (Windows Credential Manager, the macOS Keychain, or KDE Wallet, GNOME Keyring or another Secret Service on Linux), never in browser storage or prompts, and sends deduplicated, non-secret desktop alerts only for meaningful events.',
    whenToUse: 'Save each API key once; rely on desktop notifications when you step away while background work runs.',
    whereToFind: 'Project Controls → Diagnostics',
    targetTab: 'governance',
    actionLabel: 'Open Key Vault',
  },
  {
    id: 'benchmark-archive',
    category: 'recovery',
    title: 'Read-Only Model Selection Archive',
    whatItDoes: `Preserves the frozen Phase 1 benchmark evidence and score comparisons explaining why ${ARCHITECT} (glm-5.4) and ${GUIDE} (deepseek-v4.1-flash / glm-5.3-flash) were chosen.`,
    whenToUse: 'Inspect historical quality evidence at any time (strictly read-only; zero paid runs possible).',
    whereToFind: 'Model Archive tab in left rail',
    targetTab: 'archive',
    actionLabel: 'Open Archive',
  },
];

export const HelpGuideView: React.FC<HelpGuideViewProps> = ({
  selectedProject,
  overview,
  tasks,
  worker,
  projectsCount,
  onNavigate,
  onStartOpenFolder,
  onOpenSetup,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'daily' | 'execution' | 'safety' | 'recovery'>('all');

  const hasProject = projectsCount > 0 && selectedProject !== null;
  const hasLivePolicy = Boolean(overview?.live_conversation_enabled);
  const hasPlan = tasks.length > 0;
  const workerActive = Boolean(worker?.service_running);
  const hasCompleted = tasks.some((t) => t.status === 'COMPLETED');

  const filteredCapabilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CAPABILITIES.filter((cap) => {
      if (categoryFilter !== 'all' && cap.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        cap.title.toLowerCase().includes(q) ||
        cap.whatItDoes.toLowerCase().includes(q) ||
        cap.whenToUse.toLowerCase().includes(q) ||
        cap.whereToFind.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter]);

  return (
    <div className="page-container" data-testid="help-guide-view">
      {/* Unified Editorial Page Header */}
      <header className="page-header" aria-label="Guide overview">
        <div className="page-header-main">
          <h1 className="page-title">How Deciplain Works</h1>
          <p className="page-subtitle">
            Open a project folder, talk with {GUIDE} and {ARCHITECT}, give the system an objective, and let it plan, coordinate coding agents, verify results, and stop to ask you only when your decision is needed.
          </p>
        </div>
        <div className="page-header-actions">
          {onOpenSetup && (
            <button type="button" className="btn btn-secondary" onClick={onOpenSetup}>
              <Settings2 size={14} aria-hidden="true" />
              <span>Set up models</span>
            </button>
          )}
          {hasProject ? (
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('workspace')}>
              <MessageSquare size={14} aria-hidden="true" />
              <span>Open {selectedProject.label}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onStartOpenFolder}>
              <FolderKanban size={14} aria-hidden="true" />
              <span>Open Folder</span>
            </button>
          )}
        </div>
      </header>

      {/* 1. Division of Responsibility — Unified 3-Column Strip (No Boxed Cards-in-Cards) */}
      <section aria-labelledby="guide-team-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <h2 id="guide-team-heading" className="section-heading">
            <span>1. Division of Responsibility</span>
          </h2>
          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
            You set goals &amp; boundaries — the system handles routine coordination
          </span>
        </div>

        <div className="summary-strip summary-strip-3">
          <div className="summary-cell" style={{ gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <Orb kind="sol" size={32} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 'var(--fs-body-sm)', color: 'var(--text-primary)' }}>{ARCHITECT}</div>
                <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 550, color: 'var(--accent-amber-ink)' }}>Engineering Intelligence</div>
              </div>
            </div>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Owns deep project understanding, architecture, task planning (DAGs), engineering decisions, review of every passing or failing result, and replanning if you reject a direction.
            </p>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: 'auto' }}>
              Never replaced silently by {GUIDE} during an outage.
            </div>
          </div>

          <div className="summary-cell" style={{ gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <Orb kind="luna" size={32} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 'var(--fs-body-sm)', color: 'var(--text-primary)' }}>{GUIDE}</div>
                <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 550, color: 'var(--accent-luna)' }}>Conversation &amp; Coordination</div>
              </div>
            </div>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Talks with you, keeps track of status and decisions, and hands deep engineering work to {ARCHITECT} with the full context. Status updates and handoff notes cost nothing extra.
            </p>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: 'auto' }}>
              Never invents plans or approves changes on its own.
            </div>
          </div>

          <div className="summary-cell" style={{ gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <span className="author-emblem author-emblem-agent" aria-hidden="true">
                <TerminalSquare size={12} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 'var(--fs-body-sm)', color: 'var(--text-primary)' }}>Codex &amp; Claude Code</div>
                <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 550, color: 'var(--accent-green-ink)' }}>Scoped Execution Agents</div>
              </div>
            </div>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Execute bounded coding tasks assigned by {ARCHITECT} using your local authenticated tools, strictly inside approved paths. Every edit is verified in isolation and returned to {ARCHITECT} for review.
            </p>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: 'auto' }}>
              Never expand their own permissions or workspace scope.
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive 5-Step Daily Workflow — Clean Structured List */}
      <section aria-labelledby="guide-workflow-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <h2 id="guide-workflow-heading" className="section-heading">
            <span>2. Daily Workflow</span>
          </h2>
          {selectedProject && (
            <span className="badge badge-blue">Live status · {selectedProject.label}</span>
          )}
        </div>

        <div className="structured-list">
          {[
            {
              num: 1,
              done: hasProject,
              title: 'Open a local folder or start a sandbox',
              desc: 'Pick any folder with your system’s folder picker. Every folder starts read-only so nothing is ever modified until you allow it.',
              cta: hasProject ? 'Projects' : 'Open Folder',
              onClick: () => (hasProject ? onNavigate('projects') : onStartOpenFolder()),
            },
            {
              num: 2,
              done: hasLivePolicy,
              title: 'Review workspace access & optional coding agents',
              desc: 'Chat and planning work immediately under standing owner permissions with no budget setup. For code edits on non-canonical projects, optionally enable Scoped Writes and Codex/Claude Code.',
              cta: 'Project Controls',
              onClick: () => onNavigate('governance'),
            },
            {
              num: 3,
              done: hasPlan,
              title: `Explain your goal naturally to ${ARCHITECT} in Chat`,
              desc: `Describe what you want built, fixed, or analyzed. ${GUIDE} hands it to ${ARCHITECT}, who inspects the workspace and breaks the work into a verified task plan.`,
              cta: 'Open Chat',
              onClick: () => onNavigate('workspace'),
            },
            {
              num: 4,
              done: workerActive,
              title: 'Let autonomous work run in the background',
              desc: 'Start the independent background worker so tasks continue even if you close this window. You’ll receive a desktop notification only when input is genuinely needed.',
              cta: workerActive ? 'Inspect Worker' : 'Control Worker',
              onClick: () => onNavigate('governance'),
            },
            {
              num: 5,
              done: hasCompleted,
              title: 'Answer selective questions & inspect verified evidence',
              desc: 'Reply inline to ordinary clarifications (parked after 5 min while independent tasks continue), approve gated actions in-app, and inspect diffs & test runs.',
              cta: 'Tasks & Evidence',
              onClick: () => onNavigate('tasks'),
            },
          ].map((step) => (
            <div key={step.num} className="structured-row" style={{ flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: '1 1 320px', minWidth: 0 }}>
                <span className={`guide-step-badge ${step.done ? 'done' : ''}`} aria-hidden="true">
                  {step.done ? <CheckCircle2 size={13} /> : step.num}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--fs-sm)', color: 'var(--text-primary)' }}>{step.title}</div>
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', lineHeight: 1.48, marginTop: '2px' }}>
                    {step.desc}
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={step.onClick}>
                <span>{step.cta}</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Searchable Complete Capability Directory — Clean Structured Table-List */}
      <section aria-labelledby="guide-directory-heading" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <h2 id="guide-directory-heading" className="section-heading">
            <span>3. Capability Directory ({filteredCapabilities.length} of {CAPABILITIES.length})</span>
          </h2>
          <div style={{ position: 'relative', minWidth: '240px' }}>
            <Search
              size={13}
              color="var(--text-muted)"
              aria-hidden="true"
              style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              aria-label="Search Deciplain capabilities"
              placeholder="Filter features (e.g. Codex, permissions, hold)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '30px', paddingRight: searchQuery ? '28px' : '10px', width: '100%', fontSize: 'var(--fs-xs)' }}
              data-testid="capability-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear capability search"
                data-testid="capability-search-clear"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '7px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  padding: '2px',
                  borderRadius: '4px',
                }}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="tab-strip" role="tablist" aria-label="Capability categories" style={{ flexWrap: 'wrap' }}>
          {[
            { id: 'all' as const, label: 'All capabilities' },
            { id: 'daily' as const, label: 'Chat & Projects' },
            { id: 'execution' as const, label: 'Autonomous Execution' },
            { id: 'safety' as const, label: 'Permissions & Approvals' },
            { id: 'recovery' as const, label: 'Holds & Recovery' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={categoryFilter === cat.id}
              className={`tab-item ${categoryFilter === cat.id ? 'active' : ''}`}
              onClick={() => setCategoryFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="structured-list" data-testid="capability-directory-grid">
          {filteredCapabilities.map((cap) => (
            <article key={cap.id} className="structured-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: '1 1 360px', minWidth: 0 }}>
                <h3 style={{ fontSize: 'var(--fs-sm)', fontWeight: 600, color: 'var(--text-primary)' }}>{cap.title}</h3>
                <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{cap.whatItDoes}</p>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', lineHeight: 1.44 }}>
                  <strong style={{ color: 'var(--text-secondary)', fontWeight: 550 }}>When to use:</strong> {cap.whenToUse}{' '}
                  <span style={{ color: 'var(--text-faint)' }}>· {cap.whereToFind}</span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ flexShrink: 0 }}
                onClick={() => onNavigate(cap.targetTab)}
              >
                <span>{cap.actionLabel}</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* 4. Quick Status & Safety Glossary — Clean Hairline Grid */}
      <section aria-labelledby="guide-demo-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 id="guide-demo-heading" className="section-heading">
          Demonstration
        </h2>
        <details className="help-demo">
          <summary>See a recorded, simulated run of a small project</summary>
          <DemoWalkthrough headingId="guide-demo-heading" />
        </details>
      </section>

      <section aria-labelledby="guide-glossary-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 id="guide-glossary-heading" className="section-heading">
          <span>4. Status &amp; Control Reference</span>
        </h2>

        <div className="glossary-grid">
          <div className="glossary-item">
            <span className="badge badge-slate">Offline local</span>
            <span>Messages save privately to your local SQLite database with $0 spend and zero external calls.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-green">AI access active</span>
            <span>{GUIDE} and {ARCHITECT} can answer in chat and run the work your permissions allow. No local spending caps; every paid call is recorded.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-green">Read-only</span>
            <span>{ARCHITECT} can read and plan safely, but file modifications and coding-agent writes are strictly blocked.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-blue">Scoped writes</span>
            <span>Non-canonical workspace opted into verified edits limited strictly to paths in verification_contract.json.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-amber">Parked &gt;5 min</span>
            <span>An unanswered question was parked automatically while unrelated tasks continue; silence is never approval.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-red">On hold</span>
            <span>No new work is scheduled across the project after you reject a plan or put it on hold. Chat stays available; work resumes only after {ARCHITECT} re-plans and you release the hold.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-amber">Paused</span>
            <span>Background work stops at a safe point with every checkpoint kept. Chat with {GUIDE} and {ARCHITECT} stays available.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-slate">Stopped</span>
            <span>The background worker shuts down cleanly. Chat with {GUIDE} and {ARCHITECT} stays available.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-amber">AI access suspended</span>
            <span>All paid AI calls for the project stop, including chat, until you restore access. Records are kept.</span>
          </div>
          <div className="glossary-item">
            <span className="badge badge-red">AI access revoked</span>
            <span>Permanently ends the project’s permissions and stops all paid AI calls, including chat. Saving new permissions is required to continue.</span>
          </div>
        </div>
      </section>
    </div>
  );
};
