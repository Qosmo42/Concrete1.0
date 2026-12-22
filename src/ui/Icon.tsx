export type IconName =
  | 'search'
  | 'settings'
  | 'star'
  | 'plus'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'x'
  | 'copy'
  | 'edit'
  | 'trash'
  | 'sun'
  | 'camera'
  | 'image'
  | 'keyboard'
  | 'check'
  | 'wallet'
  | 'qr'
  | 'barcode'
  | 'download'
  | 'upload'
  | 'shield'
  | 'widget'
  | 'tile'
  | 'info'
  | 'moon'
  | 'more';

interface Props {
  name: IconName;
  size?: number;
  filled?: boolean;
  class?: string;
  style?: Record<string, string | number>;
}

const FILLED_ICONS = new Set<IconName>(['star']);

export function Icon({ name, size = 22, filled = false, class: className, style }: Props) {
  return (
    <svg
      class={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'star' && filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width={FILLED_ICONS.has(name) && filled ? 1.5 : 1.8}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === 'search' && (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="M16.5 16.5 21 21" />
        </>
      )}
      {name === 'settings' && (
        <>
          <path d="M4 7h9" />
          <path d="M17 7h3" />
          <circle cx="15" cy="7" r="2" />
          <path d="M4 17h3" />
          <path d="M11 17h9" />
          <circle cx="9" cy="17" r="2" />
        </>
      )}
      {name === 'star' && (
        <path d="M12 3.2l2.7 5.5 6 .9-4.35 4.24 1.03 6L12 16.94 6.62 19.8l1.03-6L3.3 9.6l6-.9L12 3.2z" />
      )}
      {name === 'plus' && (
        <>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </>
      )}
      {name === 'chevron-left' && <path d="M15 18l-6-6 6-6" />}
      {name === 'chevron-right' && <path d="M9 18l6-6-6-6" />}
      {name === 'chevron-down' && <path d="M6 9l6 6 6-6" />}
      {name === 'x' && (
        <>
          <path d="M6 6l12 12" />
          <path d="M18 6L6 18" />
        </>
      )}
      {name === 'copy' && (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </>
      )}
      {name === 'edit' && (
        <>
          <path d="M4 20h4l10-10-4-4L4 16v4z" />
          <path d="M13.5 6.5l4 4" />
        </>
      )}
      {name === 'trash' && (
        <>
          <path d="M4 7h16" />
          <path d="M9 7V4h6v3" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </>
      )}
      {name === 'sun' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" />
        </>
      )}
      {name === 'camera' && (
        <>
          <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
          <circle cx="12" cy="13" r="3.5" />
        </>
      )}
      {name === 'image' && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="2.5" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="M21 15l-5-5L5 21" />
        </>
      )}
      {name === 'keyboard' && (
        <>
          <rect x="2" y="6" width="20" height="12" rx="2.5" />
          <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h.01M17 14h.01M10 14h4" />
        </>
      )}
      {name === 'check' && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {name === 'wallet' && (
        <>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M3 10h18" />
          <path d="M15.5 14.5h2.5" />
        </>
      )}
      {name === 'qr' && (
        <>
          <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" />
          <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" />
        </>
      )}
      {name === 'barcode' && (
        <path d="M4 5v14M7 5v14M10 5v14M14 5v14M17 5v14M20 5v14" />
      )}
      {name === 'download' && (
        <>
          <path d="M12 3v12" />
          <path d="M7 10l5 5 5-5" />
          <path d="M4 20h16" />
        </>
      )}
      {name === 'upload' && (
        <>
          <path d="M12 21V9" />
          <path d="M7 14l5-5 5 5" />
          <path d="M4 4h16" />
        </>
      )}
      {name === 'shield' && (
        <>
          <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" />
          <path d="M9 12l2 2 4-4" />
        </>
      )}
      {name === 'widget' && (
        <>
          <rect x="4" y="4" width="7" height="7" rx="1.5" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" />
          <rect x="4" y="13" width="7" height="7" rx="1.5" />
          <path d="M16.5 13v7M13 16.5h7" />
        </>
      )}
      {name === 'tile' && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M7 9h2M11 9h6M7 13h6M15 13h2M7 17h2M11 17h6" />
        </>
      )}
      {name === 'info' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" />
          <path d="M12 8h.01" />
        </>
      )}
      {name === 'moon' && <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />}
      {name === 'more' && (
        <>
          <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}
