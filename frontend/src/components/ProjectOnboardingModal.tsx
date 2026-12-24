import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { OrchestratorApiError, orchestratorApi } from '../orchestratorApi';
import { NativeFolderPickResponse, RegisteredProjectItem } from '../orchestratorTypes';
import { AccessibleModal } from './AccessibleModal';
import { CopyableCommandBlock } from './CopyableCommandBlock';
import { ARCHITECT, GUIDE } from '../roleNames';

export type OnboardingModalMode = 'open_folder' | 'new_project' | 'cli';

interface ProjectOnboardingModalProps {
  open: boolean;
  initialMode?: OnboardingModalMode;
  initialPick?: NativeFolderPickResponse | null;
  onClose: () => void;
  stateRoot: string;
  onWorkspaceCreated: (project: RegisteredProjectItem) => Promise<void>;
  onRefreshProjects: () => Promise<void>;
}

function formatOnboardingError(raw: string): string {
  if (raw.includes('PROJECT_ALREADY_EXISTS')) {
    return 'A project with this name or ID is already registered. Open it from Projects, or set a different Project ID under Advanced Settings (then re-select the folder).';
  }
  if (raw.includes('FOLDER_PICK_EXPIRED') || raw.includes('FOLDER_PICK_ALREADY_USED') || raw.includes('FOLDER_PICK_INVALID')) {
    return 'That folder selection expired or was already used. Click "Change" to pick the folder again.';
  }
  if (raw.includes('FORBIDDEN_SYSTEM_DIRECTORY')) {
    return 'System directories (such as /etc or /usr) cannot be opened as projects. Choose one of your own project folders instead.';
  }
  if (raw.includes('FORBIDDEN_CREDENTIAL_DIRECTORY')) {
    return 'Sensitive credential directories (such as .ssh or .gnupg) cannot be opened as projects. Choose a regular project folder.';
  }
  if (raw.includes('STATE_ROOT_DIRECTORY_FORBIDDEN')) {
    return 'Deciplain internal state directories cannot be opened as a project. Choose a separate folder.';
  }
  if (raw.includes('INVALID_PROJECT_ID')) {
    return 'The custom Project ID under Advanced Settings contains unsupported characters. Use letters, numbers, hyphens, dots, or underscores, or leave it blank.';
  }
  if (raw.includes('FOLDER_PICKER_BUSY')) {
    return 'A desktop folder selection dialog is already open. Complete or cancel it first.';
  }
  return raw;
}

export const ProjectOnboardingModal: React.FC<ProjectOnboardingModalProps> = ({
  open,
  initialMode = 'new_project',
  initialPick = null,
  onClose,
  stateRoot,
  onWorkspaceCreated,
  onRefreshProjects,
}) => {
  const [mode, setMode] = useState<OnboardingModalMode>(initialMode);
  const [picked, setPicked] = useState<NativeFolderPickResponse | null>(initialPick);
  const [pickingFolder, setPickingFolder] = useState(false);

  const [label, setLabel] = useState('');
  const [projectId, setProjectId] = useState('');
  const [objective, setObjective] = useState('');
  const [constraintsText, setConstraintsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingCli, setCheckingCli] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError(null);
    if (initialPick && !initialPick.cancelled) {
      setPicked(initialPick);
      setLabel(initialPick.display_name || '');
      setProjectId('');
      setObjective('');
      setConstraintsText('');
    } else {
      setPicked(null);
      setLabel('');
      setProjectId('');
      setObjective('');
      setConstraintsText('');
    }
  }, [open, initialMode, initialPick]);

  const effectiveStateRoot = stateRoot || '~/.local/state/deciplain';
  const cliRegisterCommand = [
    'python3 -m integration.operator_cli project register \\',
    `  --state-root "${effectiveStateRoot}" \\`,
    '  --project-id my_repo_readonly \\',
    '  --workspace /path/to/your/approved/repo \\',
    '  --label "My Local Repository" \\',
    '  --objective "Inspect codebase and plan scoped tasks"',
  ].join('\n');

  const handleLaunchNativePicker = async () => {
    setPickingFolder(true);
    setError(null);
    try {
      const res = await orchestratorApi.pickLocalFolder();
      if (res.cancelled) {
        return;
      }
      setPicked(res);
      setLabel(res.display_name || '');
      setProjectId('');
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError) {
        setError(formatOnboardingError(err.detail));
      } else if (err instanceof Error) {
        setError(formatOnboardingError(err.message));
      } else {
        setError('Unable to open the local desktop folder picker.');
      }
    } finally {
      setPickingFolder(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const constraints = constraintsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (mode === 'open_folder') {
      if (!picked?.folder_pick_id) {
        setError('Choose a local folder first using "Choose Folder...".');
        return;
      }
      const effectiveLabel = label.trim() || picked.display_name || '';
      setSubmitting(true);
      try {
        const res = await orchestratorApi.registerPickedFolder({
          folder_pick_id: picked.folder_pick_id,
          label: effectiveLabel,
          project_id: projectId.trim() || null,
          objective: objective.trim(),
          constraints,
        });
        await onWorkspaceCreated(res.project);
        onClose();
      } catch (err: unknown) {
        if (err instanceof OrchestratorApiError) {
          setError(formatOnboardingError(err.detail));
        } else if (err instanceof Error) {
          setError(formatOnboardingError(err.message));
        } else {
          setError('Could not open this folder as a project.');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'new_project') {
      if (!label.trim()) {
        setError('Enter a project name before creating a new project.');
        labelInputRef.current?.focus();
        return;
      }
      setSubmitting(true);
      try {
        const res = await orchestratorApi.createIsolatedWorkspace({
          label: label.trim(),
          project_id: projectId.trim() || null,
          objective: objective.trim(),
          constraints,
        });
        await onWorkspaceCreated(res.project);
        onClose();
      } catch (err: unknown) {
        if (err instanceof OrchestratorApiError) {
          setError(formatOnboardingError(err.detail));
        } else if (err instanceof Error) {
          setError(formatOnboardingError(err.message));
        } else {
          setError('Could not create project.');
        }
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleCheckCli = async () => {
    setCheckingCli(true);
    setError(null);
    try {
      await onRefreshProjects();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to refresh projects.');
    } finally {
      setCheckingCli(false);
    }
  };

  const modalTitle =
    mode === 'open_folder'
      ? 'Open Project Folder'
      : mode === 'new_project'
      ? 'New Project'
      : 'Register via Terminal';

  return (
    <AccessibleModal
      open={open}
      title={modalTitle}
      onClose={onClose}
      footer={
        mode === 'cli' ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button type="button" className="btn btn-primary" onClick={handleCheckCli} disabled={checkingCli}>
              <RefreshCw size={14} aria-hidden="true" />
              <span>{checkingCli ? 'Checking...' : 'Check for Projects'}</span>
            </button>
          </>
        ) : mode === 'open_folder' && !picked ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleLaunchNativePicker}
              disabled={pickingFolder}
            >
              <FolderOpen size={14} aria-hidden="true" />
              <span>{pickingFolder ? 'Waiting for the folder picker…' : 'Choose Folder...'}</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              form="project-onboarding-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {mode === 'open_folder' ? (
                <FolderOpen size={14} aria-hidden="true" />
              ) : (
                <FolderPlus size={14} aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? mode === 'open_folder'
                    ? 'Opening...'
                    : 'Creating...'
                  : mode === 'open_folder'
                  ? 'Open Project'
                  : 'Create Project'}
              </span>
            </button>
          </>
        )
      }
    >
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="tablist" aria-label="Add project options">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'open_folder'}
          className={`btn btn-sm ${mode === 'open_folder' ? 'btn-accent' : 'btn-secondary'}`}
          onClick={() => {
            setMode('open_folder');
            setError(null);
          }}
        >
          <FolderOpen size={13} aria-hidden="true" />
          <span>Open Folder</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'new_project'}
          className={`btn btn-sm ${mode === 'new_project' ? 'btn-accent' : 'btn-secondary'}`}
          onClick={() => {
            setMode('new_project');
            setError(null);
          }}
        >
          <FolderPlus size={13} aria-hidden="true" />
          <span>New Project</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'cli'}
          className={`btn btn-sm ${mode === 'cli' ? 'btn-accent' : 'btn-secondary'}`}
          onClick={() => {
            setMode('cli');
            setError(null);
          }}
        >
          <Terminal size={13} aria-hidden="true" />
          <span>Terminal CLI</span>
        </button>
      </div>

      {error && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{error}</span>
        </div>
      )}

      {mode === 'open_folder' && !picked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Choose an existing project folder using your desktop folder picker. It opens <strong>read-only</strong> so {ARCHITECT} can inspect it safely without changing files.
          </p>
          <div className="banner banner-info" style={{ fontSize: 'var(--fs-xs)' }}>
            <span>
              You can explain your goals in chat right after opening the folder; {GUIDE} hands engineering work to {ARCHITECT}.
            </span>
          </div>
        </div>
      )}

      {(mode === 'new_project' || (mode === 'open_folder' && picked)) && (
        <form
          id="project-onboarding-form"
          noValidate
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          {mode === 'open_folder' && picked && (
            <div
              style={{
                padding: '12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Selected folder
                </span>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <span className="badge badge-green">Read-only</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleLaunchNativePicker}
                    disabled={pickingFolder || submitting}
                  >
                    Change
                  </button>
                </div>
              </div>
              <div className="mono break-anywhere" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
                {picked.path_preview}
              </div>
              {picked.is_canonical_system_repo && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--fs-xs)', color: 'var(--accent-amber-ink)' }}>
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>Canonical System repository — writes are permanently disabled.</span>
                </div>
              )}
            </div>
          )}

          {mode === 'new_project' && (
            <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Creates a clean, self-contained local workspace. It starts read-only and never touches other files on your machine.
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label htmlFor="onboarding-label-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Project name
            </label>
            <input
              ref={labelInputRef}
              id="onboarding-label-input"
              type="text"
              placeholder={mode === 'open_folder' && picked?.display_name ? picked.display_name : 'e.g. API Refactor Sandbox'}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError(null);
              }}
              disabled={submitting}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            <ShieldCheck size={14} color="var(--accent-green)" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span>
              Opens read-only. You can describe your goals in chat after opening.
            </span>
          </div>

          <details className="tech-details">
            <summary>
              <ChevronRight size={13} aria-hidden="true" />
              <span>Advanced Settings</span>
            </summary>
            <div className="tech-details-body" style={{ gap: '10px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="onboarding-objective-input" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                  Initial objective (optional — you can also explain it in chat)
                </label>
                <textarea
                  id="onboarding-objective-input"
                  rows={2}
                  placeholder="Optional starting note or goal for this project"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="onboarding-id-input" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                  Project ID (auto-generated from name if blank)
                </label>
                <input
                  id="onboarding-id-input"
                  type="text"
                  className="mono"
                  placeholder={picked?.suggested_project_id || 'e.g. my_project'}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="onboarding-constraints-input" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                  Constraints (one per line, optional)
                </label>
                <textarea
                  id="onboarding-constraints-input"
                  rows={2}
                  placeholder="Offline inspection only&#10;No external API calls"
                  value={constraintsText}
                  onChange={(e) => setConstraintsText(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                Isolated project database stored under <span className="mono break-anywhere">{effectiveStateRoot}</span> · Read-only workspace · Offline by default.
                {picked?.is_canonical_system_repo && (
                  <>
                    {' '}Canonical repo write policy: <span className="mono">allowed_write_paths: []</span>.
                  </>
                )}
              </div>
            </div>
          </details>
        </form>
      )}

      {mode === 'cli' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            You can also register an explicitly approved directory read-only from your terminal. Newly registered projects appear immediately when you refresh.
          </p>
          <CopyableCommandBlock label="Register local repository (read-only)" command={cliRegisterCommand} />
        </div>
      )}
    </AccessibleModal>
  );
};
