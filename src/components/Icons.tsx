import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  };
}

export function SendIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.2 19.6 20.4 12 4.2 4.4l2.4 6.2L14 12l-7.4 1.4-2.4 6.2Z" />
    </svg>
  );
}

export function AttachIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m16.5 6.5-8.1 8.1a2.5 2.5 0 0 0 3.5 3.5l8.8-8.8a4.2 4.2 0 0 0-5.9-5.9l-9 9a5.8 5.8 0 0 0 8.2 8.2l6.2-6.2" />
    </svg>
  );
}

export function MicIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7" />
    </svg>
  );
}

export function MicOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m3 3 18 18" />
      <path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.4V6a3 3 0 0 0-5.7-1.3" />
      <path d="M5.5 10.5a6.5 6.5 0 0 0 10.7 4.9M18.5 10.5a6.4 6.4 0 0 1-.8 3.1M12 17v4M8.5 21h7" />
    </svg>
  );
}

export function CallIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.36 2.3.55 3.6.55a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.22 2.21Z" />
    </svg>
  );
}

export function CallEndIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.3 15.2a12.3 12.3 0 0 1 17.4 0l.8.8a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0l-2-2a1 1 0 0 1-.3-.7v-1.7a9.7 9.7 0 0 0-7.4 0v1.7a1 1 0 0 1-.3.7l-2 2a1 1 0 0 1-1.4 0l-2.1-2.1a1 1 0 0 1 0-1.4l.8-.8Z" />
    </svg>
  );
}

export function QrIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" />
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 6.5h16M4 12h16M4 17.5h16" />
    </svg>
  );
}

export function GuideIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2.1-2.4 3.4M12 17h.01" />
    </svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3 4.5 6.2v5.3c0 4.8 3.2 8.9 7.5 10 4.3-1.1 7.5-5.2 7.5-10V6.2L12 3Z" />
      <path d="m9.2 12 2 2 3.8-4" />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20.2 15.1A8.5 8.5 0 0 1 8.9 3.8a8.8 8.8 0 1 0 11.3 11.3Z" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function HashIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 9h14M4 15h14M10 3.5 8 20.5M16 3.5l-2 17" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 4v11m0 0-4-4m4 4 4-4M4.5 19.5h15" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 7h16M9.5 3.5h5M6.5 7l.8 12.2A1.8 1.8 0 0 0 9.1 21h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7" />
    </svg>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 8.5A2 2 0 0 1 6 6.5h2l1.4-2h5.2l1.4 2h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.5Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </svg>
  );
}

export function VolumeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11 5.5 6.5 9H3.5v6h3L11 18.5v-13Z" />
      <path d="M15.2 8.8a4.5 4.5 0 0 1 0 6.4M18 6a8.5 8.5 0 0 1 0 12" />
    </svg>
  );
}

export function VolumeOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11 5.5 6.5 9H3.5v6h3L11 18.5v-13Z" />
      <path d="m15.5 9.5 5 5M20.5 9.5l-5 5" />
    </svg>
  );
}

export function OpenTabIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14 4h6v6M10 14 20 4M19 13.5v5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5h5" />
    </svg>
  );
}

export function LinkIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.5 14.5 14.5 9.5" />
      <path d="M7.5 16.5 6 18a3.8 3.8 0 0 1-5.4-5.4l3-3A3.8 3.8 0 0 1 9 9.6" transform="translate(2.5 -1) scale(0.9)" />
      <path d="M16.5 7.5 18 6a3.8 3.8 0 0 1 5.4 5.4l-3 3a3.8 3.8 0 0 1-5.4 0" transform="translate(-2.5 1) scale(0.9)" />
    </svg>
  );
}

export function UnplugIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m19 5-3 3M5 19l3-3M9 7l8 8M7 9l8 8M14 4l6 6M4 14l6 6" />
    </svg>
  );
}

export function ImageIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="4" width="17" height="16" rx="3" />
      <circle cx="9" cy="9.5" r="1.5" />
      <path d="m20.5 15.5-4.4-4.4a1.2 1.2 0 0 0-1.7 0L6.5 19.5" />
    </svg>
  );
}

export function FileIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8.5L14 3.5Z" />
      <path d="M13.5 3.5V9H18.5" />
      <path d="M9 13h6M9 16.5h4" />
    </svg>
  );
}

export function VideoIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="6" width="13" height="12" rx="3" />
      <path d="m16 10.5 4.2-2.6a.9.9 0 0 1 1.3.8v6.6a.9.9 0 0 1-1.3.8L16 13.5" />
    </svg>
  );
}

export function VideoOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m3 3 18 18" />
      <path d="M10.6 6H13a3 3 0 0 1 3 3v2.5M16 15v.5a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 2.2-2.9" />
      <path d="m16 10.5 4.2-2.6a.9.9 0 0 1 1.3.8v6.6a.9.9 0 0 1-1.3.8L16 13.5" />
    </svg>
  );
}

export function FlipCameraIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M18.5 9A7 7 0 0 0 6.2 6.8L4 9" />
      <path d="M4 4.5V9h4.5" />
      <path d="M5.5 15a7 7 0 0 0 12.3 2.2L20 15" />
      <path d="M20 19.5V15h-4.5" />
    </svg>
  );
}

export function MinimizeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 14h6v6M20 10h-6V4M14 10l6.5-6.5M3.5 20.5 10 14" />
    </svg>
  );
}

export function ExpandIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
    </svg>
  );
}
