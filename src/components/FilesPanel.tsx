import { useState, type FormEvent } from 'react';
import { FileText, Search, Sparkles } from 'lucide-react';
import type { FileSearchResult } from '../types';
import { HudPanel } from './HudPanel';

interface FilesPanelProps {
  query: string;
  results: FileSearchResult[];
  onSearch: (q: string) => void;
  onOpenFile: (path: string) => void;
  onSummarizeFile: (path: string) => void;
  delayMs?: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FilesPanel({
  query,
  results,
  onSearch,
  onOpenFile,
  onSummarizeFile,
  delayMs = 120,
}: FilesPanelProps) {
  const [input, setInput] = useState(query);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSearch(input.trim());
  }

  return (
    <HudPanel
      title="File Search Results"
      subtitle="Confined strictly to ALLOWED_FOLDERS"
      delayMs={delayMs}
      bodyClassName="space-y-3"
    >
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search PDF, DOCX, TXT…"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-950/85 border border-cyan-500/30 rounded-[2px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
          />
        </div>
        <button
          type="submit"
          className="px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-wider rounded-[2px] border border-cyan-400/50 bg-cyan-500/18 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer shrink-0"
        >
          Find
        </button>
      </form>

      {results.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">
          No matching files in ALLOWED_FOLDERS.
        </p>
      ) : (
        <div className="max-h-[190px] overflow-y-auto divide-y divide-cyan-500/12">
          {results.map((file) => (
            <div key={file.path} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenFile(file.path)}
                className="flex items-start gap-2 min-w-0 text-left group cursor-pointer"
                title={`Click to open ${file.path}`}
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs text-slate-100 group-hover:text-cyan-200 truncate transition-colors">
                    {file.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    {file.folder} · {formatBytes(file.sizeBytes)}
                  </div>
                </div>
              </button>
              {['.txt', '.md', '.csv', '.pdf', '.docx', '.json'].includes(file.ext) && (
                <button
                  type="button"
                  onClick={() => onSummarizeFile(file.path)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono uppercase text-amber-300 border border-amber-500/35 rounded-[2px] hover:bg-amber-500/15 transition-colors cursor-pointer shrink-0"
                  title="Ask JARVIS to summarize this file"
                >
                  <Sparkles className="w-3 h-3" />
                  Sum
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </HudPanel>
  );
}
