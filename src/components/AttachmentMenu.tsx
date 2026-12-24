import { useEffect, useRef } from 'react';
import { CameraIcon, FileIcon, ImageIcon } from './Icons';

interface AttachmentMenuProps {
  open: boolean;
  onClose: () => void;
  onPickMedia: () => void;
  onPickDocument: () => void;
  onPickCamera: () => void;
}

export function AttachmentMenu({
  open,
  onClose,
  onPickMedia,
  onPickDocument,
  onPickCamera,
}: AttachmentMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('[data-attachment-trigger="true"]')) return;
      onClose();
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const fileItems = [
    {
      id: 'media',
      label: 'Photo or Video',
      hint: 'JPG, PNG, GIF, MP4',
      icon: <ImageIcon className="h-[18px] w-[18px]" />,
      action: onPickMedia,
    },
    {
      id: 'document',
      label: 'Document or File',
      hint: 'PDF, TXT, ZIP, any format',
      icon: <FileIcon className="h-[18px] w-[18px]" />,
      action: onPickDocument,
    },
    {
      id: 'camera',
      label: 'Camera Snapshot',
      hint: 'Capture from device camera',
      icon: <CameraIcon className="h-[18px] w-[18px]" />,
      action: onPickCamera,
    },
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Share options"
      className="apple-panel attachment-pop absolute bottom-[calc(100%+10px)] left-0 z-30 w-[268px] max-w-[calc(100vw-24px)] rounded-[24px] p-2 sm:w-[284px]"
    >
      <div className="px-3 pb-1.5 pt-1 text-[11px] font-medium tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
        Share Offline
      </div>

      <div className="flex flex-col gap-0.5">
        {fileItems.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              item.action();
            }}
            className="group flex min-h-[50px] w-full items-center gap-3 rounded-[16px] px-2.5 py-2 text-left transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/85 active:scale-[0.99]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] transition-colors group-hover:bg-[var(--md-sys-color-primary)] group-hover:text-[var(--md-sys-color-on-primary)]">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-[var(--md-sys-color-on-surface)]">
                {item.label}
              </span>
              <span className="block truncate text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                {item.hint}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-1.5 flex items-center justify-between border-t border-[var(--md-sys-color-outline-variant)]/40 px-3 pb-1 pt-2 text-[10px] text-[var(--md-sys-color-on-surface-variant)]">
        <span>Local P2P only</span>
        <span className="tabular-nums">Max 2 MB</span>
      </div>
    </div>
  );
}
