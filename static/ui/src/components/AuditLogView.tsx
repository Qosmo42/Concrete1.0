import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuditEvent, Role } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';

export interface AuditLogViewProps {
  role: Role;
}

const EVENT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All Events' },
  { value: 'run.*', label: 'run.* (Agent Runs)' },
  { value: 'budget.*', label: 'budget.* (Budgets & Caps)' },
  { value: 'pricing.updated', label: 'pricing.updated' },
  { value: 'role.*', label: 'role.* (Role Overrides)' },
  { value: 'settings.updated', label: 'settings.updated' },
  { value: 'report.published', label: 'report.published' },
];

function getEventBadgeClass(eventType: string): string {
  if (eventType === 'budget.blocked' || eventType === 'run.failed' || eventType === 'run.capped') {
    return 'status-pill status-pill--failed';
  }
  if (eventType === 'budget.warning' || eventType === 'run.expired') {
    return 'budget-status-badge budget-status-badge--warning';
  }
  if (eventType === 'run.completed' || eventType === 'report.published') {
    return 'status-pill status-pill--completed';
  }
  return 'status-pill status-pill--running';
}

function formatMetadataJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AuditLogView({ role }: AuditLogViewProps) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [actor, setActor] = useState('');
  const [eventType, setEventType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [issueKey, setIssueKey] = useState('');

  const fetchEvents = useCallback(
    async (filters: {
      actor: string;
      eventType: string;
      startDate: string;
      endDate: string;
      projectKey: string;
      issueKey: string;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const payload: Record<string, unknown> = { limit: 200 };
        if (filters.actor.trim()) payload.actor = filters.actor.trim();
        if (filters.eventType.trim()) payload.eventType = filters.eventType.trim();
        if (filters.startDate.trim()) payload.startDate = filters.startDate.trim();
        if (filters.endDate.trim()) payload.endDate = filters.endDate.trim();
        if (filters.projectKey.trim()) payload.projectKey = filters.projectKey.trim().toUpperCase();
        if (filters.issueKey.trim()) payload.issueKey = filters.issueKey.trim().toUpperCase();

        const rows = await invokeResolver<AuditEvent[]>('listAuditEvents', payload);
        setEvents(Array.isArray(rows) ? rows : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Audit Events.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (role === 'Admin') {
      void fetchEvents({
        actor: '',
        eventType: '',
        startDate: '',
        endDate: '',
        projectKey: '',
        issueKey: '',
      });
    }
  }, [role, fetchEvents]);

  if (role !== 'Admin') {
    return (
      <section className="card" data-testid="audit-access-required">
        <h2 className="section-title">Audit Log</h2>
        <div className="alert alert--error" role="alert">
          <strong>Admin access required.</strong> Only users with the Admin Role can inspect the
          org-wide append-only Audit Event log. Current Role: {role}.
        </div>
      </section>
    );
  }

  function handleApplyFilters(event: FormEvent) {
    event.preventDefault();
    void fetchEvents({ actor, eventType, startDate, endDate, projectKey, issueKey });
  }

  function handleClearFilters() {
    setActor('');
    setEventType('');
    setStartDate('');
    setEndDate('');
    setProjectKey('');
    setIssueKey('');
    void fetchEvents({
      actor: '',
      eventType: '',
      startDate: '',
      endDate: '',
      projectKey: '',
      issueKey: '',
    });
  }

  return (
    <div className="budgets-view" data-testid="audit-log-view">
      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Filter Audit Events</h2>
        </div>

        <form onSubmit={handleApplyFilters} className="run-form">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Actor</span>
              <input
                aria-label="Actor"
                type="text"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                placeholder="Name or account ID"
              />
            </label>

            <label className="field">
              <span className="field__label">Event Type</span>
              <select
                aria-label="Event Type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
              >
                {EVENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field__label">Start Date</span>
              <input
                aria-label="Start Date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field__label">End Date</span>
              <input
                aria-label="End Date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field__label">Project Key</span>
              <input
                aria-label="Project Key"
                type="text"
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value)}
                placeholder="e.g. PLAT"
              />
            </label>

            <label className="field">
              <span className="field__label">Jira Issue Key</span>
              <input
                aria-label="Jira Issue Key"
                type="text"
                value={issueKey}
                onChange={(e) => setIssueKey(e.target.value)}
                placeholder="e.g. PLAT-42"
              />
            </label>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={loading}>
              {loading ? 'Filtering...' : 'Apply Filters'}
            </button>
            <button type="button" className="btn btn--secondary" onClick={handleClearFilters}>
              Clear
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Append-Only Audit Events ({events.length})</h2>
        </div>

        {error && (
          <div className="alert alert--error mb-8" role="alert">
            {error}
          </div>
        )}

        {loading && events.length === 0 ? (
          <p className="loading-state">Loading Audit Events...</p>
        ) : events.length === 0 ? (
          <p className="empty-state">No Audit Events match the current filters.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Event Type</th>
                  <th>Actor</th>
                  <th>Project / Issue</th>
                  <th>Summary</th>
                  <th>Metadata</th>
                </tr>
              </thead>
              <tbody>
                {events.map((evt) => {
                  const isExpanded = expandedId === evt.id;
                  const scopeLabel = [evt.projectKey, evt.issueKey].filter(Boolean).join(' / ') || '—';
                  return (
                    <Fragment key={evt.id}>
                      <tr>
                        <td className="mono">{evt.createdAt}</td>
                        <td>
                          <span className={getEventBadgeClass(evt.eventType)}>
                            {evt.eventType}
                          </span>
                        </td>
                        <td>
                          <div className="target-cell">
                            <strong>{evt.actorName}</strong>
                            <span className="mono muted">{evt.actorAccountId}</span>
                          </div>
                        </td>
                        <td className="mono">{scopeLabel}</td>
                        <td>{evt.summary}</td>
                        <td>
                          <button
                            type="button"
                            className="link-button"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedId(isExpanded ? null : evt.id)}
                          >
                            {isExpanded ? 'Hide JSON' : 'View JSON'}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={6}>
                            <div className="deliverable-box">
                              <div className="deliverable-box__header">Metadata JSON</div>
                              <pre className="deliverable-box__body" data-testid={`audit-metadata-${evt.id}`}>
                                {formatMetadataJson(evt.metadataJson)}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
