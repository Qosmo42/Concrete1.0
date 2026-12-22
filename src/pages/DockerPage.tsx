import { AlertTriangle, Box, CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { DockerProjectItem, DockerfileValidationResult } from '../types';

export function DockerPage() {
  const [items, setItems] = useState<DockerProjectItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [editorText, setEditorText] = useState('');
  const [validation, setValidation] = useState<DockerfileValidationResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await apiFetch<{ items: DockerProjectItem[] }>('/api/docker/projects');
    setItems(res.items);
    if (!selectedId && res.items[0]) {
      setSelectedId(res.items[0].projectId);
      setEditorText(res.items[0].dockerfileContent || defaultTemplate(res.items[0].framework));
      setValidation(res.items[0].validation);
    }
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const defaultTemplate = (fw: string) =>
    fw === 'python'
      ? `FROM python:3.11-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nRUN useradd --create-home appuser\nUSER appuser\nEXPOSE 8000\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]`
      : `FROM node:20-alpine AS builder\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM node:20-alpine AS runner\nWORKDIR /app\nRUN addgroup -S appgroup && adduser -S appuser -G appgroup\nCOPY --from=builder /app/dist ./dist\nUSER appuser\nEXPOSE 3000\nCMD ["node", "dist/server.js"]`;

  const handleSelectProject = (item: DockerProjectItem) => {
    setSelectedId(item.projectId);
    setEditorText(item.dockerfileContent || defaultTemplate(item.framework));
    setValidation(item.validation);
    setStatusMsg(null);
  };

  const handleValidate = async (save: boolean) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ validation: DockerfileValidationResult }>('/api/docker/validate', {
        method: 'POST',
        body: JSON.stringify({ content: editorText, projectId: selectedId, save }),
      });
      setValidation(res.validation);
      if (save) {
        setStatusMsg('Dockerfile saved and validated statically. Builds run only on isolated GitHub Actions runners.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Docker Management
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Inspect Dockerfile detection and run static best-practice checks. Arbitrary Docker commands are never executed on the web server.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>Isolated CI runner policy active</span>
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-12 text-center text-sm text-slate-500">
          Add a project to inspect or author its Dockerfile configuration.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2.5">
            {items.map((item) => (
              <button
                key={item.projectId}
                type="button"
                onClick={() => handleSelectProject(item)}
                className={`w-full text-left rounded-xl border p-4 cursor-pointer transition-colors ${
                  selectedId === item.projectId
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-slate-900 dark:text-white flex items-center gap-2 truncate">
                    <Box className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.projectName}</span>
                  </span>
                  <span className={`text-xs font-medium shrink-0 ${item.hasDockerfile ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                    {item.hasDockerfile ? 'Detected' : 'Missing'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 font-mono truncate">{item.repoFullName} · {item.framework}</p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-300">Dockerfile</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleValidate(false)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Validate statically
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleValidate(true)}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Save & validate
                  </button>
                </div>
              </div>
              <textarea
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                rows={13}
                spellCheck={false}
                className="w-full bg-[#0b1120] text-slate-100 p-4 font-mono text-xs leading-relaxed focus:outline-none"
              />
            </div>

            {statusMsg && (
              <p className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                {statusMsg}
              </p>
            )}

            {validation && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    {validation.valid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-red-600" aria-hidden="true" />
                    )}
                    <span>{validation.valid ? 'Dockerfile passed static checks' : 'Dockerfile needs attention'}</span>
                  </h3>
                  <div className="text-xs text-slate-500">
                    Multi-stage: {validation.isMultiStage ? 'Yes' : 'No'} · Non-root user: {validation.usesNonRootUser ? 'Yes' : 'No'}
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>Base images: <code className="font-mono text-slate-900 dark:text-slate-200">{validation.baseImages.join(', ') || 'None'}</code></span>
                  <span>Exposed ports: <code className="font-mono text-slate-900 dark:text-slate-200">{validation.exposedPorts.join(', ') || 'None'}</code></span>
                </div>

                {validation.issues.length > 0 && (
                  <ul className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    {validation.issues.map((issue, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs">
                        {issue.severity === 'error' ? (
                          <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                        ) : issue.severity === 'warning' ? (
                          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                        )}
                        <span className="text-slate-700 dark:text-slate-300">{issue.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
