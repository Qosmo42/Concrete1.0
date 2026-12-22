import React from "react";

export type IconName =
  | "check"
  | "x"
  | "arrow-right"
  | "arrow-up"
  | "arrow-down"
  | "plus"
  | "star"
  | "bolt"
  | "lock"
  | "heart"
  | "bell"
  | "search"
  | "sparkle"
  | "clock"
  | "alert"
  | "play"
  | "terminal"
  | "code"
  | "chart"
  | "user"
  | "globe"
  | "shield"
  | "leaf"
  | "cart"
  | "chat"
  | "calendar"
  | "camera"
  | "map-pin"
  | "gift"
  | "music";

const P: Record<IconName, React.ReactNode> = {
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  "arrow-right": <path d="M4 12h15m-6-6 6 6-6 6" />,
  "arrow-up": <path d="M12 20V5m-6 6 6-6 6 6" />,
  "arrow-down": <path d="M12 4v15m-6-6 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7Z" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Zm4 4h4" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  sparkle: <path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  alert: <path d="M12 4 2.8 19.5h18.4Zm0 6v4m0 3v.5" />,
  play: <path d="M8 5v14l11-7Z" />,
  terminal: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="m7 10 3 2.5L7 15m5.5 0H17" />
    </>
  ),
  code: <path d="m8.5 7-5 5 5 5m7-10 5 5-5 5" />,
  chart: <path d="M4 20V10m6 10V4m6 16v-7m4 7H3" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z" />
    </>
  ),
  shield: <path d="M12 2.8 4.5 5.8v6c0 4.7 3.2 8.1 7.5 9.4 4.3-1.3 7.5-4.7 7.5-9.4v-6Zm-3.2 9.4 2.3 2.3 4.2-4.6" />,
  leaf: <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Zm0 0 7-7" />,
  cart: <path d="M3 4h2.5l2.2 10.5h10l2-7.5H7m2 12.5h.01M17 19h.01" />,
  chat: <path d="M4 5h16v11H9l-5 4Z" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4m7-4v4" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4Z" />
      <circle cx="12" cy="13" r="3.4" />
    </>
  ),
  "map-pin": (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  gift: <path d="M4 10h16v10H4Zm-1-4h18v4H3Zm9 0v14M12 6c-1-3-5-3-5-.5S12 6 12 6s5-.5 5-3-4-2.5-5 3Z" />,
  music: (
    <>
      <path d="M9 18V5.5l11-2V16" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
};

const flatten = (n: React.ReactNode): React.ReactElement[] => {
  if (!React.isValidElement(n)) return [];
  if (n.type === React.Fragment) return React.Children.toArray((n.props as { children: React.ReactNode }).children).flatMap(flatten);
  return [n];
};

/** Stroke icon set (24 px grid). `progress` draws the stroke on (0..1). */
export const Icon: React.FC<{ name: IconName; size?: number; color?: string; strokeWidth?: number; fill?: string; progress?: number; style?: React.CSSProperties }> = ({
  name,
  size = 32,
  color = "currentColor",
  strokeWidth = 2,
  fill = "none",
  progress,
  style,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill}
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0, ...style }}
  >
    {progress == null
      ? P[name]
      : flatten(P[name]).map((el, i) =>
          React.cloneElement(el as React.ReactElement<Record<string, unknown>>, {
            key: i,
            pathLength: 1,
            strokeDasharray: 1,
            strokeDashoffset: 1 - Math.max(0, Math.min(1, progress)),
          }),
        )}
  </svg>
);
