import { useState } from 'react';
import {
  LAN_KIT_HOW_IT_WORKS,
  LAN_KIT_INDEX_HTML,
  LAN_KIT_README,
  LAN_KIT_REQUIREMENTS,
  LAN_KIT_SERVER_PY,
  LAN_KIT_SWIFT_MAIN,
  LAN_KIT_SWIFT_PACKAGE,
  LAN_KIT_SWIFT_README,
  LAN_KIT_SWIFT_TREE,
  LAN_KIT_SWIFT_WINDOWS_STEPS,
  LAN_KIT_TREE,
  LAN_KIT_WINDOWS_STEPS,
} from '../lib/lanKit';
import { triggerDownload } from '../lib/format';
import { CheckIcon, CopyIcon, DownloadIcon } from './Icons';

type ServerEngine = 'python' | 'swift';

interface KitFileEntry {
  label: string;
  downloadName: string;
  mime: string;
  content: string;
}

const ENGINE_FILES: Record<ServerEngine, KitFileEntry[]> = {
  python: [
    { label: 'server.py', downloadName: 'server.py', mime: 'text/x-python;charset=utf-8', content: LAN_KIT_SERVER_PY },
    { label: 'static/index.html', downloadName: 'index.html', mime: 'text/html;charset=utf-8', content: LAN_KIT_INDEX_HTML },
    { label: 'requirements.txt', downloadName: 'requirements.txt', mime: 'text/plain;charset=utf-8', content: LAN_KIT_REQUIREMENTS },
    { label: 'README.md', downloadName: 'README.md', mime: 'text/markdown;charset=utf-8', content: LAN_KIT_README },
  ],
  swift: [
    { label: 'Sources/App/main.swift', downloadName: 'main.swift', mime: 'text/x-swift;charset=utf-8', content: LAN_KIT_SWIFT_MAIN },
    { label: 'Package.swift', downloadName: 'Package.swift', mime: 'text/x-swift;charset=utf-8', content: LAN_KIT_SWIFT_PACKAGE },
    { label: 'static/index.html', downloadName: 'index.html', mime: 'text/html;charset=utf-8', content: LAN_KIT_INDEX_HTML },
    { label: 'README.md', downloadName: 'README.md', mime: 'text/markdown;charset=utf-8', content: LAN_KIT_SWIFT_README },
  ],
};

const SWIFT_HOW_IT_WORKS = [
  {
    title: 'Native Swift Concurrency (Actor Hub)',
    body: 'Sources/App/main.swift uses a Swift actor to coordinate connected WebSocket clients, rooms, nicknames, and direct messages safely across threads with low memory overhead.',
  },
  {
    title: 'Same HTTP & WebSocket Protocol (Port 8000)',
    body: 'Vapor serves the exact same static/index.html client and /ws JSON protocol as the Python server. Any phone or laptop on the same Wi-Fi or hotspot joins at http://<host-ip>:8000.',
  },
  {
    title: 'Windows, macOS & Linux Ready',
    body: 'Compiles directly with your existing Windows Swift toolchain via swift run. After Vapor is fetched on the first build, the compiled server runs 100% offline with zero external servers.',
  },
];

export function LanKitView() {
  const [engine, setEngine] = useState<ServerEngine>('python');
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const files = ENGINE_FILES[engine];
  const currentFile = files[activeFileIdx] || files[0];
  const tree = engine === 'python' ? LAN_KIT_TREE : LAN_KIT_SWIFT_TREE;
  const howItWorks = engine === 'python' ? LAN_KIT_HOW_IT_WORKS : SWIFT_HOW_IT_WORKS;
  const runSteps = engine === 'python' ? LAN_KIT_WINDOWS_STEPS : LAN_KIT_SWIFT_WINDOWS_STEPS;

  function switchEngine(next: ServerEngine) {
    setEngine(next);
    setActiveFileIdx(0);
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  }

  function downloadAll() {
    files.forEach((f, idx) => {
      setTimeout(() => triggerDownload(f.downloadName, f.content, f.mime), idx * 150);
    });
  }

  return (
    <div className="md-scroll flex-1 overflow-y-auto bg-transparent px-4 pb-8 pt-5 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        {/* Top Header Row — single balanced line on tablet & desktop */}
        <header className="flex flex-col gap-3.5 pb-1 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
              Offline Windows &amp; LAN Kit
            </h1>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              {engine === 'python'
                ? 'Python (FastAPI + WebSockets) with UDP broadcast discovery and a standalone offline chat client.'
                : 'Swift (Vapor 4 + WebSockets) with a native actor hub serving the same offline chat client.'}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            {/* Engine Switcher Pill */}
            <div
              role="tablist"
              aria-label="LAN server engine"
              className="apple-pill inline-flex h-[42px] shrink-0 items-center gap-1 rounded-full p-1"
            >
              {(
                [
                  { id: 'python', label: 'Python LAN' },
                  { id: 'swift', label: 'Swift LAN' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={engine === opt.id}
                  onClick={() => switchEngine(opt.id)}
                  className={`min-h-[32px] whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-all ${
                    engine === opt.id
                      ? 'apple-pill-active bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={downloadAll}
              className="inline-flex h-[42px] shrink-0 items-center gap-2 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-highest)] px-4 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:border-[var(--md-sys-color-primary)]/40 hover:bg-[var(--md-sys-color-secondary-container)] whitespace-nowrap"
            >
              <DownloadIcon className="h-4 w-4 shrink-0" />
              <span>Download All</span>
            </button>
          </div>
        </header>

        {/* Row 1: Balanced 2-Column Bento (Folder Structure + How It Works) */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
          <section className="apple-inset-card flex flex-col gap-3 rounded-[24px] p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                1. Folder Structure
              </h2>
              <span className="rounded-full border border-[var(--md-sys-color-outline-variant)]/60 bg-[var(--md-sys-color-surface)]/70 px-2.5 py-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                {engine === 'python' ? 'Python' : 'Swift'}
              </span>
            </div>
            <pre className="flex-1 overflow-x-auto rounded-[16px] border border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface)]/90 p-4 font-mono-data text-xs leading-6 text-[var(--md-sys-color-on-surface)] md-scroll">
              {tree}
            </pre>
          </section>

          <section className="apple-inset-card flex flex-col gap-3 rounded-[24px] p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                2. How It Works
              </h2>
              <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Zero internet required
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between gap-2.5">
              {howItWorks.map((item, idx) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-[16px] border border-[var(--md-sys-color-outline-variant)]/35 bg-[var(--md-sys-color-surface)]/70 px-3.5 py-3"
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-[11px] font-semibold tabular-nums text-[var(--md-sys-color-on-primary-container)]">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--md-sys-color-on-surface)]">
                      {item.title}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Row 2: Complete Starter Code with unified toolbar */}
        <section className="apple-inset-card flex flex-col gap-3.5 rounded-[24px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              3. Complete Starter Code
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copy(`${engine}:${currentFile.label}`, currentFile.content)}
                className="inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)]/80 px-3.5 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] whitespace-nowrap"
              >
                {copiedId === `${engine}:${currentFile.label}` ? (
                  <CheckIcon className="h-3.5 w-3.5" />
                ) : (
                  <CopyIcon className="h-3.5 w-3.5" />
                )}
                <span>{copiedId === `${engine}:${currentFile.label}` ? 'Copied' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(currentFile.downloadName, currentFile.content, currentFile.mime)}
                className="apple-pill-active inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>{currentFile.downloadName}</span>
              </button>
            </div>
          </div>

          <div className="apple-pill inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-[20px] p-1 sm:rounded-full">
            {files.map((file, idx) => (
              <button
                key={`${engine}-${file.label}`}
                type="button"
                onClick={() => setActiveFileIdx(idx)}
                className={`min-h-[32px] whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-all ${
                  activeFileIdx === idx
                    ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                {file.label}
              </button>
            ))}
          </div>

          <pre className="max-h-[440px] overflow-auto rounded-[16px] border border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface)]/95 p-4 font-mono-data text-xs leading-6 text-[var(--md-sys-color-on-surface)] md-scroll">
            {currentFile.content}
          </pre>
        </section>

        {/* Row 3: Windows 11 Run Instructions */}
        <section className="apple-inset-card flex flex-col gap-3 rounded-[24px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              4. Windows 11 Run Instructions ({engine === 'python' ? 'Python' : 'Swift'})
            </h2>
            <button
              type="button"
              onClick={() => copy(`win:${engine}`, runSteps)}
              className="inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)]/80 px-3.5 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] whitespace-nowrap"
            >
              {copiedId === `win:${engine}` ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
              <span>{copiedId === `win:${engine}` ? 'Copied' : 'Copy Commands'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-[16px] border border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface)]/95 p-4 font-mono-data text-xs leading-6 text-[var(--md-sys-color-on-surface)] md-scroll">
            {runSteps}
          </pre>
        </section>
      </div>
    </div>
  );
}
