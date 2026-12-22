import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Trash2, Upload, X } from 'lucide-react';
import type { AppDataState } from '../types';
import {
  exportJsonBackup,
  exportRegistrationsCsv,
  exportResultsCsv,
  parseBackupData,
} from '../store';

interface DataDrawerProps {
  open: boolean;
  onClose: () => void;
  data: AppDataState;
  onImportData: (next: AppDataState) => void;
  onClearAll: () => void;
}

export function DataDrawer({
  open,
  onClose,
  data,
  onImportData,
  onClearAll,
}: DataDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text) as unknown;
      const validated = parseBackupData(parsedJson);
      onImportData(validated);
      setFeedback({ kind: 'success', text: 'Backup records restored successfully.' });
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Could not import file. Please select a valid JSON backup.',
      });
    }
  };

  const totalRecords =
    data.classes.length +
    data.recitations.length +
    data.results.length +
    data.notices.length +
    data.registrations.length;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-drawer-title"
    >
      <div
        className="absolute inset-0 bg-[#041E14]/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md bg-[#0C3F2B] border-l border-[#F5F1E8]/15 h-full flex flex-col">
        <div className="px-6 py-5 border-b border-[#F5F1E8]/15 flex items-center justify-between">
          <h2 id="data-drawer-title" className="font-display text-2xl font-semibold text-[#F5F1E8]">
            Manage Records & Backup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#D6DFD8] hover:text-[#F5F1E8] hover:bg-[#135138] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <p className="text-sm text-[#D6DFD8] leading-relaxed">
            Records are stored locally in this browser with zero dummy data. Export a backup file
            regularly to keep your classes, Qirat &amp; Manqabat entries, notices, and results safe.
          </p>

          <dl className="divide-y divide-[#F5F1E8]/10 border-y border-[#F5F1E8]/10 text-sm">
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#98B0A1]">Diniyiat Classes</dt>
              <dd className="font-mono-tabular text-[#F5F1E8]">{data.classes.length}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#98B0A1]">Qirat &amp; Manqabat Entries</dt>
              <dd className="font-mono-tabular text-[#F5F1E8]">{data.recitations.length}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#98B0A1]">Student Results</dt>
              <dd className="font-mono-tabular text-[#F5F1E8]">{data.results.length}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#98B0A1]">Published Notices</dt>
              <dd className="font-mono-tabular text-[#F5F1E8]">{data.notices.length}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#98B0A1]">Student Form Submissions</dt>
              <dd className="font-mono-tabular text-[#F5F1E8]">{data.registrations.length}</dd>
            </div>
          </dl>

          {feedback ? (
            <div
              role="status"
              className={`px-4 py-3 rounded-md text-sm border ${
                feedback.kind === 'success'
                  ? 'border-[#D5B16C]/40 bg-[#073121] text-[#D5B16C]'
                  : 'border-[#A83232]/60 bg-[#3B1515]/50 text-[#F5C2C2]'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#F5F1E8]">Export &amp; Restore</h3>
            <button
              type="button"
              onClick={() => {
                exportJsonBackup(data);
                setFeedback({ kind: 'success', text: 'JSON backup downloaded.' });
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md bg-[#D5B16C] text-[#073121] hover:bg-[#E2C280] text-sm font-semibold transition-colors cursor-pointer"
            >
              <span>Download Full Backup (JSON)</span>
              <Download className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                exportResultsCsv(data.results);
                setFeedback({
                  kind: 'success',
                  text:
                    data.results.length > 0
                      ? 'Results CSV downloaded.'
                      : 'Empty CSV template downloaded.',
                });
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] hover:bg-[#135138] text-sm font-medium transition-colors cursor-pointer"
            >
              <span>Export Results (CSV)</span>
              <FileSpreadsheet className="w-4 h-4 text-[#D5B16C]" />
            </button>

            <button
              type="button"
              onClick={() => {
                exportRegistrationsCsv(data.registrations);
                setFeedback({
                  kind: 'success',
                  text:
                    data.registrations.length > 0
                      ? 'Student submissions CSV downloaded.'
                      : 'Empty submissions CSV template downloaded.',
                });
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] hover:bg-[#135138] text-sm font-medium transition-colors cursor-pointer"
            >
              <span>Export Student Submissions (CSV)</span>
              <FileSpreadsheet className="w-4 h-4 text-[#D5B16C]" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] hover:bg-[#135138] text-sm font-medium transition-colors cursor-pointer"
            >
              <span>Restore from Backup (JSON)</span>
              <Upload className="w-4 h-4 text-[#D5B16C]" />
            </button>
          </div>

          <div className="pt-5 border-t border-[#F5F1E8]/15 space-y-3">
            <h3 className="text-sm font-semibold text-[#F5F1E8]">Clear Local Data</h3>
            {!confirmClear ? (
              <button
                type="button"
                disabled={totalRecords === 0}
                onClick={() => setConfirmClear(true)}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-md border border-[#A83232]/60 text-[#F5C2C2] hover:bg-[#A83232]/20 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium transition-colors cursor-pointer"
              >
                <span>Delete All Saved Records</span>
                <Trash2 className="w-4 h-4" />
              </button>
            ) : (
              <div className="p-4 rounded-md border border-[#A83232]/60 bg-[#073121] space-y-3">
                <p className="text-xs text-[#F5C2C2] leading-relaxed">
                  This permanently removes all saved classes, Qirat &amp; Manqabat entries,
                  results, notices, and group details from this browser.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                      setFeedback({ kind: 'success', text: 'All local records cleared.' });
                    }}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-[#A83232] text-[#F5F1E8] hover:bg-[#8E2929] transition-colors cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-[#F5F1E8]/20 text-[#D6DFD8] hover:text-[#F5F1E8] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
