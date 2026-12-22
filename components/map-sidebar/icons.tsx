import type { ReactNode } from "react";

const Icon = ({ size = 16, strokeWidth = 2, children }: { size?: number; strokeWidth?: number; children: ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const BufferIcon = () => (
  <Icon size={18}>
    <circle cx="12" cy="12" r="8" strokeDasharray="2 2" />
    <circle cx="12" cy="12" r="2" fill="currentColor" />
  </Icon>
);

export const ChartIcon = () => (
  <Icon size={14} strokeWidth={2.5}>
    <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />
  </Icon>
);

export const ClockIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon size={12} strokeWidth={2.5}>
    <path d="M18 6L6 18M6 6l12 12" />
  </Icon>
);

export const CrosshairIcon = () => (
  <Icon size={14}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </Icon>
);

export const DownloadIcon = () => (
  <Icon size={14}>
    <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
  </Icon>
);

export const InfoIcon = () => (
  <Icon size={17}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 11v6M12 7.5v.01" />
  </Icon>
);

export const OpacityIcon = () => (
  <Icon size={17}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" />
  </Icon>
);

export const PauseIcon = () => (
  <Icon size={16} strokeWidth={3}>
    <path d="M8 5v14M16 5v14" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon size={16}>
    <path d="M7 4l13 8-13 8z" fill="currentColor" />
  </Icon>
);

export const RouteIcon = () => (
  <Icon size={18}>
    <circle cx="6" cy="19" r="2.5" />
    <circle cx="18" cy="5" r="2.5" />
    <path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5" />
  </Icon>
);

export const RulerIcon = () => (
  <Icon size={18}>
    <path d="M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2" />
  </Icon>
);

export const ThermometerIcon = () => (
  <Icon size={18}>
    <path d="M14 14.8V4.5a2.5 2.5 0 0 0-5 0v10.3a4.5 4.5 0 1 0 5 0zM11.5 9v9M18 5h3M18 9h3" />
  </Icon>
);

export const TreeIcon = () => (
  <Icon size={18}>
    <path d="M12 2 6.5 9H9l-4 6h14l-4-6h2.5zM12 15v7" />
  </Icon>
);

export const WalkIcon = () => (
  <Icon size={18}>
    <circle cx="13" cy="4" r="2" />
    <path d="M15 22l-2-7-3-2 1-5 4 2 3 1" />
    <path d="M8 14l3-5" />
  </Icon>
);

export const BikeIcon = () => (
  <Icon size={18}>
    <circle cx="6" cy="17" r="4" />
    <circle cx="18" cy="17" r="4" />
    <path d="M6 17l4-8h6l2 4M10 6h3" />
  </Icon>
);

export const CarIcon = () => (
  <Icon size={18}>
    <path d="M4 16V9l3-5h10l3 5v7M4 16h16M4 16v3h2v-3M18 16v3h2v-3" />
    <circle cx="7" cy="13" r="1" fill="currentColor" />
    <circle cx="17" cy="13" r="1" fill="currentColor" />
  </Icon>
);
