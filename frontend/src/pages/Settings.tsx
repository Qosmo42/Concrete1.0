import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson2,
  Gauge,
  HardDrive,
  PackageCheck,
  RefreshCw,
  Save,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wifi,
} from "lucide-react";
import {
  api,
  errorMessage,
  type ReaExportResult,
  type ReaStatus,
  type Settings,
} from "../lib/api";
import { useAsync } from "../lib/hooks";
import { formatBytes } from "../lib/format";
import { downloadText } from "../lib/download";
import { useToast } from "../components/Toast";
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Panel,
  PanelHeader,
  Toggle,
  cx,
} from "../components/ui";

const TIMEOUT_MIN = 1;
const TIMEOUT_MAX = 120;
const BYTES_MIN = 1024;
const BYTES_MAX = 10 * 1024 * 1024;

export default function Settings() {
  const toast = useToast();

  const health = useAsync((signal) => api.health(signal), []);
  const settings = useAsync((signal) => api.getSettings(signal), []);
  const dashboard = useAsync((signal) => api.dashboard(signal), []);
  const rea = useAsync((signal) => api.reaStatus(signal), []);

  const saved: Settings | null = settings.data?.settings ?? null;

  const [allowPrivate, setAllowPrivate] = useState(false);
  const [timeoutText, setTimeoutText] = useState("15");
  const [bytesText, setBytesText] = useState(String(2 * 1024 * 1024));
  const [confirmPrivateOpen, setConfirmPrivateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [reaHost, setReaHost] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ReaExportResult | null>(null);

  // Copy saved settings into the form whenever they change on the server.
  useEffect(() => {
    if (!saved) return;
    setAllowPrivate(saved.allow_private_network);
    setTimeoutText(String(saved.request_timeout));
    setBytesText(String(saved.max_response_bytes));
    setFormError(null);
  }, [saved]);

  const timeoutValue = Number(timeoutText);
  const bytesValue = Number(bytesText);
  const timeoutValid = Number.isFinite(timeoutValue) && timeoutValue >= TIMEOUT_MIN && timeoutValue <= TIMEOUT_MAX;
  const bytesValid = Number.isFinite(bytesValue) && bytesValue >= BYTES_MIN && bytesValue <= BYTES_MAX;

  const dirty = useMemo(() => {
    if (!saved) return false;
    return (
      allowPrivate !== saved.allow_private_network ||
      (timeoutValid && timeoutValue !== saved.request_timeout) ||
      (bytesValid && bytesValue !== saved.max_response_bytes)
    );
  }, [saved, allowPrivate, timeoutValid, timeoutValue, bytesValid, bytesValue]);

  const onTogglePrivate = (next: boolean) => {
    if (next && !(saved?.allow_private_network ?? false)) {
      setConfirmPrivateOpen(true);
      return;
    }
    setAllowPrivate(next);
  };

  const saveSettings = async () => {
    setFormError(null);
    if (!timeoutValid) {
      setFormError(`Request timeout must be between ${TIMEOUT_MIN} and ${TIMEOUT_MAX} seconds.`);
      return;
    }
    if (!bytesValid) {
      setFormError(`Maximum response size must be between ${BYTES_MIN} bytes and ${BYTES_MAX} bytes (10 MB).`);
      return;
    }
    setSaving(true);
    try {
      const enablingPrivate = allowPrivate && !(saved?.allow_private_network ?? false);
      const response = await api.updateSettings({
        allow_private_network: allowPrivate,
        request_timeout: timeoutValue,
        max_response_bytes: Math.round(bytesValue),
        ...(allowPrivate ? { confirm_private_network: true } : {}),
      });
      settings.setData(response);
      const changed = response.changed ?? [];
      if (changed.length === 0) {
        toast.success("Settings unchanged", "The saved configuration already matched your values.");
      } else {
        toast.success("Settings saved", `Updated: ${changed.join(", ")}.`);
      }
      if (enablingPrivate) {
        toast.info("Private network testing enabled", "Requests to localhost and private ranges are now allowed until you switch this off.");
      }
      dashboard.reload();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toast.error("Could not save settings", message);
    } finally {
      setSaving(false);
    }
  };

  const clearHistory = async () => {
    setClearing(true);
    try {
      const outcome = await api.clearHistory();
      setClearOpen(false);
      toast.success("Request history cleared", `${outcome.deleted} ${outcome.deleted === 1 ? "entry" : "entries"} removed.`);
      dashboard.reload();
    } catch (err) {
      toast.error("Could not clear history", errorMessage(err));
    } finally {
      setClearing(false);
    }
  };

  const exportRea = async () => {
    setExportError(null);
    setExporting(true);
    try {
      const outcome = await api.reaExport({ host: reaHost.trim() || null });
      setExportResult(outcome);
      toast.success("REA bundle exported", `${outcome.entries} ${outcome.entries === 1 ? "entry" : "entries"} · ${outcome.files.length} files written.`);
    } catch (err) {
      const message = errorMessage(err);
      setExportError(message);
      toast.error("REA export failed", message);
    } finally {
      setExporting(false);
    }
  };

  const counts = dashboard.data?.counts;

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Review the backend connection, tune how requests are executed, control private-network testing and manage the data stored in this workspace."
        actions={
          <Button
            variant="primary"
            icon={Save}
            loading={saving}
            onClick={() => void saveSettings()}
            disabled={!saved || !dirty || saving}
          >
            Save changes
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {/* Execution settings */}
          <Panel>
            <PanelHeader
              title="Request execution"
              subtitle="Applies to every request sent from the Builder, Collections and the REA export"
              icon={Gauge}
              actions={dirty ? <span className="badge border-amber-400/30 bg-amber-400/10 text-amber-200">Unsaved changes</span> : null}
            />
            {settings.error ? (
              <div className="p-4">
                <ErrorBanner message={settings.error} onRetry={settings.reload} />
              </div>
            ) : settings.loading && !settings.data ? (
              <LoadingBlock label="Loading settings…" />
            ) : (
              <div className="space-y-5 p-5">
                {/* Private network */}
                <div
                  className={cx(
                    "rounded-xl border px-4 py-4 transition-colors",
                    allowPrivate ? "border-amber-400/35 bg-amber-400/8" : "border-ink-750/80 bg-ink-925/50",
                  )}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-[13.5px] font-medium text-mist-100">
                        {allowPrivate ? <ShieldAlert className="h-4 w-4 text-amber-300" /> : <ShieldCheck className="h-4 w-4 text-signal-300" />}
                        Allow private network targets
                      </p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">
                        {allowPrivate
                          ? "Requests to localhost, private IP ranges and internal hostnames are currently permitted. Turn this off as soon as you are done testing."
                          : "Blocked by default. Requests to localhost, 127.0.0.0/8, private ranges and link-local addresses are refused before any connection is made."}
                      </p>
                    </div>
                    <Toggle checked={allowPrivate} onChange={onTogglePrivate} label="Allow private network targets" disabled={saving} />
                  </div>
                  {allowPrivate ? (
                    <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/25 bg-ink-950/40 px-3 py-2 text-[12px] leading-relaxed text-amber-100/90">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      Only enable this when you own the target or have explicit permission to test it. Saving requires explicit confirmation.
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Request timeout (seconds)"
                    hint={
                      timeoutValid
                        ? `Requests are aborted after ${timeoutValue} ${timeoutValue === 1 ? "second" : "seconds"}. Allowed: ${TIMEOUT_MIN}–${TIMEOUT_MAX}.`
                        : `Enter a value between ${TIMEOUT_MIN} and ${TIMEOUT_MAX}.`
                    }
                  >
                    <input
                      className={cx("input input-mono", !timeoutValid && "border-rose-500/60")}
                      type="number"
                      inputMode="decimal"
                      min={TIMEOUT_MIN}
                      max={TIMEOUT_MAX}
                      step="any"
                      value={timeoutText}
                      onChange={(event) => setTimeoutText(event.target.value)}
                      aria-invalid={!timeoutValid}
                    />
                  </Field>
                  <Field
                    label="Maximum response size (bytes)"
                    hint={
                      bytesValid
                        ? `${formatBytes(Math.round(bytesValue))} — larger responses are cut off and flagged as truncated. Allowed: 1 KB – 10 MB.`
                        : `Enter a value between ${BYTES_MIN} and ${BYTES_MAX} bytes.`
                    }
                  >
                    <>
                      <input
                        className={cx("input input-mono", !bytesValid && "border-rose-500/60")}
                        type="number"
                        inputMode="numeric"
                        min={BYTES_MIN}
                        max={BYTES_MAX}
                        step={1024}
                        value={bytesText}
                        onChange={(event) => setBytesText(event.target.value)}
                        aria-invalid={!bytesValid}
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[512 * 1024, 2 * 1024 * 1024, 5 * 1024 * 1024, 10 * 1024 * 1024].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={cx("chip", bytesValue === preset && "chip-active")}
                            onClick={() => setBytesText(String(preset))}
                          >
                            {formatBytes(preset)}
                          </button>
                        ))}
                      </div>
                    </>
                  </Field>
                </div>

                {formError ? (
                  <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/8 px-3.5 py-2.5 text-[12.5px] text-rose-200">
                    {formError}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-800/70 pt-4">
                  <span className="text-[12px] text-mist-500">
                    {saved
                      ? `Saved: timeout ${saved.request_timeout}s · max ${formatBytes(saved.max_response_bytes)} · private targets ${
                          saved.allow_private_network ? "allowed" : "blocked"
                        }`
                      : "Loading saved values…"}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      icon={RefreshCw}
                      onClick={() => {
                        if (!saved) return;
                        setAllowPrivate(saved.allow_private_network);
                        setTimeoutText(String(saved.request_timeout));
                        setBytesText(String(saved.max_response_bytes));
                        setFormError(null);
                      }}
                      disabled={!saved || !dirty || saving}
                    >
                      Discard
                    </Button>
                    <Button variant="primary" icon={Save} loading={saving} onClick={() => void saveSettings()} disabled={!saved || !dirty}>
                      Save changes
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </Panel>

          {/* Backend connection */}
          <Panel>
            <PanelHeader title="Backend connection" subtitle="Live information from the API server" icon={Server} />
            {health.error ? (
              <div className="p-4">
                <ErrorBanner message={health.error} onRetry={health.reload} />
              </div>
            ) : health.loading && !health.data ? (
              <LoadingBlock label="Checking backend…" className="py-8" />
            ) : health.data ? (
              <div className="p-5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium",
                      health.data.status === "ok"
                        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                        : "border-amber-400/30 bg-amber-400/10 text-amber-200",
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {health.data.status === "ok" ? "Connected" : health.data.status}
                  </span>
                  <span className="text-[13.5px] font-semibold text-mist-100">{health.data.name}</span>
                  <span className="font-mono text-[11.5px] text-mist-500">v{health.data.version}</span>
                </div>
                {health.data.tagline ? <p className="mt-2 text-[13px] text-mist-400">{health.data.tagline}</p> : null}
                <dl className="mt-4 grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2">
                  <div>
                    <dt className="text-mist-500">Product</dt>
                    <dd className="mt-0.5 text-mist-200">
                      {health.data.name} by {health.data.company}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-mist-500">API base</dt>
                    <dd className="mt-0.5 font-mono text-mist-200">same origin · /api</dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" icon={RefreshCw} onClick={health.reload} loading={health.loading}>
                    Re-check
                  </Button>
                </div>
              </div>
            ) : null}
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          {/* Data management */}
          <Panel>
            <PanelHeader title="Workspace data" subtitle="What is currently stored in the local database" icon={Database} />
            {dashboard.error ? (
              <div className="p-4">
                <ErrorBanner message={dashboard.error} onRetry={dashboard.reload} />
              </div>
            ) : dashboard.loading && !dashboard.data ? (
              <LoadingBlock label="Loading workspace data…" className="py-8" />
            ) : dashboard.data ? (
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <CountTile label="Endpoints" value={counts?.endpoints ?? 0} icon={FileJson2} />
                  <CountTile label="Collections" value={counts?.collections ?? 0} icon={Database} />
                  <CountTile label="Saved requests" value={counts?.saved_requests ?? 0} icon={PackageCheck} />
                  <CountTile label="Imports" value={counts?.imports ?? 0} icon={HardDrive} />
                  <CountTile label="History entries" value={counts?.history ?? 0} icon={Gauge} />
                  <CountTile label="Hosts" value={counts?.hosts ?? 0} icon={Wifi} />
                </div>
                <div className="rounded-xl border border-ink-750/80 bg-ink-925/50 px-4 py-3.5">
                  <p className="text-[13px] font-medium text-mist-100">Clear request history</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">
                    Deletes every recorded execution and its stored response body. Endpoints, imports, collections and saved requests are kept.
                  </p>
                  <Button
                    size="sm"
                    variant="danger"
                    icon={Trash2}
                    className="mt-3"
                    disabled={clearing || (counts?.history ?? 0) === 0}
                    onClick={() => setClearOpen(true)}
                  >
                    Clear history ({(counts?.history ?? 0).toLocaleString()})
                  </Button>
                </div>
                <p className="text-[11.5px] leading-relaxed text-mist-500">
                  The database lives on the machine running the backend. Back it up by copying the data folder — masked secrets are safe to store, real
                  credentials are never written there.
                </p>
              </div>
            ) : null}
          </Panel>

          {/* REA / RAE integration */}
          <Panel>
            <PanelHeader title="REA integration" subtitle="Export an evidence bundle for the external REA / RAE tooling" icon={PackageCheck} />
            {rea.error ? (
              <div className="p-4">
                <ErrorBanner message={rea.error} onRetry={rea.reload} />
              </div>
            ) : rea.loading && !rea.data ? (
              <LoadingBlock label="Checking REA availability…" className="py-8" />
            ) : rea.data ? (
              <ReaPanel
                status={rea.data}
                host={reaHost}
                onHostChange={setReaHost}
                exporting={exporting}
                exportError={exportError}
                exportResult={exportResult}
                onExport={() => void exportRea()}
                onReload={rea.reload}
                hosts={dashboard.data?.hosts.map((item) => item.host) ?? []}
              />
            ) : null}
          </Panel>
        </div>
      </div>

      {/* Explicit confirmation before enabling private-network testing */}
      <Modal
        open={confirmPrivateOpen}
        onClose={() => setConfirmPrivateOpen(false)}
        title="Enable private network testing?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmPrivateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={ShieldAlert}
              onClick={() => {
                setAllowPrivate(true);
                setConfirmPrivateOpen(false);
                toast.info("Private network testing staged", "Press “Save changes” to apply it.");
              }}
            >
              I understand, enable
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] leading-relaxed text-mist-300">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3.5 py-3 text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              With this enabled, APIXTRACT can send requests to <strong>localhost</strong>, private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16),
              link-local addresses and internal hostnames.
            </span>
          </div>
          <p>By confirming you state that you own these systems or have explicit permission to test them, and you accept responsibility for any requests sent to them.</p>
          <p className="text-mist-500">
            The setting is saved together with the explicit confirmation the backend requires (<code className="font-mono">confirm_private_network</code>).
            You can switch it off again at any time without confirmation.
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={clearOpen}
        title="Clear request history?"
        message={
          <>
            All {(counts?.history ?? 0).toLocaleString()} recorded {(counts?.history ?? 0) === 1 ? "execution" : "executions"} and their stored responses will be
            deleted permanently. Collections, saved requests and endpoints stay untouched.
          </>
        }
        confirmLabel="Clear history"
        busy={clearing}
        onConfirm={() => void clearHistory()}
        onClose={() => setClearOpen(false)}
      />
    </div>
  );
}

function CountTile({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Database }) {
  return (
    <div className="rounded-xl border border-ink-750/80 bg-ink-925/60 px-3.5 py-2.5">
      <Icon className="mb-1 h-3.5 w-3.5 text-signal-300" />
      <p className="font-mono text-[20px] leading-tight font-semibold text-mist-100">{value.toLocaleString()}</p>
      <p className="mt-0.5 text-[11.5px] text-mist-500">{label}</p>
    </div>
  );
}

function ReaPanel({
  status,
  host,
  hosts,
  onHostChange,
  exporting,
  exportError,
  exportResult,
  onExport,
  onReload,
}: {
  status: ReaStatus;
  host: string;
  hosts: string[];
  onHostChange: (value: string) => void;
  exporting: boolean;
  exportError: string | null;
  exportResult: ReaExportResult | null;
  onExport: () => void;
  onReload: () => void;
}) {
  const downloadHar = () => {
    if (!exportResult) return;
    downloadText("evidence.har", JSON.stringify(exportResult.har, null, 2), "application/json;charset=utf-8");
  };
  const downloadManifest = () => {
    if (!exportResult) return;
    downloadText("manifest.json", JSON.stringify(exportResult.manifest, null, 2), "application/json;charset=utf-8");
  };

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cx(
            "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium",
            status.available ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-ink-600 bg-ink-800 text-mist-300",
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {status.available ? "REA command detected" : "REA command not installed"}
        </span>
        {status.configured_by_env ? <span className="badge">configured by env</span> : null}
        <Button size="xs" variant="ghost" icon={RefreshCw} onClick={onReload} className="ml-auto">
          Re-check
        </Button>
      </div>

      <dl className="grid gap-x-6 gap-y-3 text-[12.5px]">
        <div>
          <dt className="text-mist-500">Command</dt>
          <dd className="mt-0.5 font-mono text-mist-200">
            {status.command}
            {status.command_path ? <span className="text-mist-500"> · {status.command_path}</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-mist-500">Repositories</dt>
          <dd className="mt-0.5 font-mono text-[12px] break-words text-mist-300">
            {status.rea_repo}
            <br />
            {status.rae_repo}
          </dd>
        </div>
      </dl>

      {status.notes ? (
        <p className="rounded-xl border border-ink-750/80 bg-ink-925/50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-mist-400">{status.notes}</p>
      ) : null}

      <div className="rounded-xl border border-ink-750/80 bg-ink-925/50 p-4">
        <p className="text-[13px] font-medium text-mist-100">Export evidence bundle</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">
          Builds a HAR file plus manifest from the workspace endpoints and writes them to the backend’s exports folder. Secrets stay masked. You can download
          the HAR straight to your computer as well.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field label="Host filter" hint="Leave empty to export every host.">
            <input
              className="input input-mono"
              list="rea-host-options"
              value={host}
              spellCheck={false}
              placeholder="e.g. api.northwind-pay.example"
              onChange={(event) => onHostChange(event.target.value)}
            />
          </Field>
          <datalist id="rea-host-options">
            {hosts.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <Button variant="primary" icon={Download} loading={exporting} onClick={onExport} className="sm:mb-0.5">
            Export bundle
          </Button>
        </div>

        {exportError ? (
          <p role="alert" className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/8 px-3 py-2 text-[12.5px] text-rose-200">
            {exportError}
          </p>
        ) : null}

        {exportResult ? (
          <div className="mt-4 space-y-3 rounded-xl border border-emerald-400/25 bg-emerald-400/6 p-3.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
              <span className="font-medium text-emerald-100">Bundle ready</span>
              <span className="text-mist-300">
                {exportResult.entries} {exportResult.entries === 1 ? "entry" : "entries"} · {exportResult.files.length} files
              </span>
            </div>
            <p className="font-mono text-[11.5px] break-all text-mist-400">{exportResult.directory}</p>
            <ul className="space-y-0.5 font-mono text-[11.5px] text-mist-400">
              {exportResult.files.map((file) => (
                <li key={file} className="truncate">
                  {file}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={FileJson2} onClick={downloadHar}>
                Download evidence.har
              </Button>
              <Button size="sm" icon={FileJson2} onClick={downloadManifest}>
                Download manifest.json
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
