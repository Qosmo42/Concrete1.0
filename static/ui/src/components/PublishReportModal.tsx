import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Role, SpendReportRequest, SpendReportResult } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';

export interface ConfluenceSpaceOption {
  id: string;
  key: string;
  name: string;
  type?: string;
}

export interface PublishReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role;
  projectKey?: string | null;
  defaultStartDate?: string;
  defaultEndDate?: string;
  defaultIncludeSimulated?: boolean;
}

function defaultDateRange(): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date(end.getTime());
  start.setUTCDate(start.getUTCDate() - 29);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export function PublishReportModal({
  isOpen,
  onClose,
  role,
  projectKey,
  defaultStartDate,
  defaultEndDate,
  defaultIncludeSimulated = false,
}: PublishReportModalProps) {
  const initialDates = useMemo(() => defaultDateRange(), []);

  const [spaces, setSpaces] = useState<ConfluenceSpaceOption[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [spacesError, setSpacesError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [scopeProjectKey, setScopeProjectKey] = useState(projectKey ?? '');
  const [startDate, setStartDate] = useState(defaultStartDate ?? initialDates.startDate);
  const [endDate, setEndDate] = useState(defaultEndDate ?? initialDates.endDate);
  const [includeSimulated, setIncludeSimulated] = useState(defaultIncludeSimulated);

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SpendReportResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setScopeProjectKey(projectKey ?? '');
    setStartDate(defaultStartDate ?? initialDates.startDate);
    setEndDate(defaultEndDate ?? initialDates.endDate);
    setIncludeSimulated(defaultIncludeSimulated);
    setTitle('');
    setError(null);
    setResult(null);

    if (role === 'Member') {
      setSpaces([]);
      setSpacesError('Members are not authorized to publish Spend Reports to Confluence.');
      return;
    }

    let cancelled = false;
    setLoadingSpaces(true);
    setSpacesError(null);

    void (async () => {
      try {
        const res = await invokeResolver<ConfluenceSpaceOption[]>('listConfluenceSpaces');
        if (cancelled) return;
        const list = Array.isArray(res) ? res : [];
        setSpaces(list);
        setSpaceId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ''));
      } catch (err) {
        if (cancelled) return;
        setSpaces([]);
        setSpacesError(
          err instanceof Error ? err.message : 'Unable to load Confluence Spaces.'
        );
      } finally {
        if (!cancelled) {
          setLoadingSpaces(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, role, projectKey, defaultStartDate, defaultEndDate, defaultIncludeSimulated, initialDates]);

  if (!isOpen) {
    return null;
  }

  const isScopeLocked = Boolean(projectKey);
  const selectedSpace = spaces.find((s) => s.id === spaceId);
  const defaultTitlePreview =
    (isScopeLocked ? projectKey : scopeProjectKey.trim().toUpperCase())
      ? `SlopWatcher Report — ${(isScopeLocked ? projectKey : scopeProjectKey.trim().toUpperCase())} (${startDate} to ${endDate})`
      : `SlopWatcher Report — Organization-Wide (${startDate} to ${endDate})`;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (role === 'Member') {
      setError('Forbidden: Members cannot publish Spend Reports.');
      return;
    }
    if (!spaceId) {
      setError('Please select a target Confluence Space.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Start date and end date are required.');
      return;
    }
    if (startDate > endDate) {
      setError('Start date must be on or before end date.');
      return;
    }

    const effectiveProject = isScopeLocked
      ? projectKey!.trim().toUpperCase()
      : scopeProjectKey.trim().toUpperCase() || null;

    if (role === 'Manager' && !effectiveProject) {
      setError('Managers must specify an administered Project key (org-wide reports are Admin-only).');
      return;
    }

    const request: SpendReportRequest = {
      title: title.trim() || undefined,
      spaceId,
      spaceKey: selectedSpace?.key,
      projectKey: effectiveProject,
      startDate,
      endDate,
      includeSimulated,
    };

    setPublishing(true);
    try {
      const published = await invokeResolver<SpendReportResult>(
        'publishSpendReport',
        request as unknown as Record<string, unknown>
      );
      setResult(published);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to publish Spend Report to Confluence.'
      );
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-report-modal-title"
      data-testid="publish-report-modal"
    >
      <div className="modal-dialog">
        <div className="section-header">
          <h2 id="publish-report-modal-title" className="panel-title" style={{ margin: 0 }}>
            Publish Spend Report to Confluence
          </h2>
          <button
            type="button"
            className="link-button"
            onClick={onClose}
            aria-label="Close modal"
          >
            Close
          </button>
        </div>

        <p className="helper-text">
          Creates a formatted Confluence page with executive KPIs, Cost Basis breakdown, top
          Projects, Agents &amp; Backing Models, scoped Employee Rankings, and Budget alerts.
        </p>

        {spacesError ? (
          <div className="alert alert--error" role="alert" data-testid="spaces-error-alert">
            {spacesError}
          </div>
        ) : null}

        {error ? (
          <div className="alert alert--error" role="alert" data-testid="publish-error-alert">
            {error}
          </div>
        ) : null}

        {result ? (
          <div className="alert alert--success" role="status" data-testid="publish-success-alert">
            <strong>Spend Report published:</strong>{' '}
            <a
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="published-report-link"
            >
              {result.title}
            </a>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="run-form">
          <label className="field">
            <span className="field__label">Report Title (optional)</span>
            <input
              type="text"
              aria-label="Report Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={defaultTitlePreview}
              disabled={publishing}
            />
          </label>

          <label className="field">
            <span className="field__label">Confluence Space</span>
            <select
              aria-label="Confluence Space"
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value)}
              disabled={publishing || loadingSpaces || spaces.length === 0}
            >
              {loadingSpaces ? (
                <option value="">Loading Confluence Spaces…</option>
              ) : spaces.length === 0 ? (
                <option value="">No Confluence Spaces available</option>
              ) : (
                spaces.map((space) => (
                  <option key={space.id} value={space.id}>
                    {space.name} ({space.key})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Scope</span>
            {isScopeLocked ? (
              <input
                type="text"
                aria-label="Scope"
                value={`Project ${projectKey}`}
                readOnly
                disabled
              />
            ) : role === 'Admin' ? (
              <input
                type="text"
                aria-label="Scope Project Key"
                value={scopeProjectKey}
                onChange={(e) => setScopeProjectKey(e.target.value)}
                placeholder="Organization-Wide (leave blank) or enter Project key e.g. PLAT"
                disabled={publishing}
              />
            ) : (
              <input
                type="text"
                aria-label="Scope Project Key"
                value={scopeProjectKey}
                onChange={(e) => setScopeProjectKey(e.target.value)}
                placeholder="Enter administered Project key e.g. PLAT"
                disabled={publishing}
                required
              />
            )}
          </label>

          <div className="form-grid">
            <label className="field">
              <span className="field__label">Start Date</span>
              <input
                type="date"
                aria-label="Report Start Date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={publishing}
              />
            </label>
            <label className="field">
              <span className="field__label">End Date</span>
              <input
                type="date"
                aria-label="Report End Date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={publishing}
              />
            </label>
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={includeSimulated}
              onChange={(e) => setIncludeSimulated(e.target.checked)}
              disabled={publishing}
              data-testid="report-include-simulated-checkbox"
            />
            Include Simulated Spend Entries (dry-run data)
          </label>

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={
                publishing ||
                loadingSpaces ||
                role === 'Member' ||
                spaces.length === 0 ||
                !spaceId
              }
              data-testid="confirm-publish-report-btn"
            >
              {publishing ? 'Publishing…' : 'Publish to Confluence'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onClose}
              disabled={publishing}
            >
              {result ? 'Done' : 'Cancel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
