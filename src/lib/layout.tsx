import React from "react";
import { AbsoluteFill } from "remotion";
import { useLayout } from "./theme";

type Align = "start" | "center" | "end" | "stretch";
const flexAlign = (a?: Align) => (a === "start" ? "flex-start" : a === "end" ? "flex-end" : a === "stretch" ? "stretch" : "center");

/** Full-frame flex centre. */
export const Center: React.FC<{ children: React.ReactNode; gap?: number; direction?: "column" | "row"; style?: React.CSSProperties }> = ({ children, gap = 0, direction = "column", style }) => (
  <AbsoluteFill style={{ display: "flex", flexDirection: direction, alignItems: "center", justifyContent: "center", gap, ...style }}>{children}</AbsoluteFill>
);

/** Flex stack. */
export const Stack: React.FC<{
  children: React.ReactNode;
  direction?: "column" | "row";
  gap?: number;
  align?: Align;
  justify?: Align | "between";
  wrap?: boolean;
  width?: number | string;
  style?: React.CSSProperties;
}> = ({ children, direction = "column", gap = 24, align = "center", justify = "center", wrap, width, style }) => (
  <div
    style={{
      display: "flex",
      flexDirection: direction,
      gap,
      alignItems: flexAlign(align),
      justifyContent: justify === "between" ? "space-between" : flexAlign(justify as Align),
      flexWrap: wrap ? "wrap" : "nowrap",
      width,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Row: React.FC<React.ComponentProps<typeof Stack>> = (p) => <Stack direction="row" {...p} />;

/** CSS grid with equal columns. */
export const Grid: React.FC<{ children: React.ReactNode; columns?: number; gap?: number; width?: number | string; style?: React.CSSProperties }> = ({ children, columns = 2, gap = 24, width, style }) => (
  <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap, width, ...style }}>{children}</div>
);

/**
 * Frame with safe padding (bigger top/bottom on vertical, where platforms overlay UI).
 * Content is a centred column by default.
 */
export const SafeArea: React.FC<{ children: React.ReactNode; align?: Align; justify?: Align | "between"; gap?: number; pad?: number; style?: React.CSSProperties }> = ({
  children,
  align = "center",
  justify = "center",
  gap = 32,
  pad,
  style,
}) => {
  const L = useLayout();
  const p = pad ?? L.pad;
  return (
    <AbsoluteFill
      style={{
        padding: `${pad ?? L.safeTop}px ${p}px ${pad ?? L.safeBottom}px`,
        display: "flex",
        flexDirection: "column",
        alignItems: flexAlign(align),
        justifyContent: justify === "between" ? "space-between" : flexAlign(justify as Align),
        gap,
        ...style,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const Spacer: React.FC<{ size?: number; flex?: boolean }> = ({ size = 24, flex }) => <div style={flex ? { flex: 1 } : { width: size, height: size, flexShrink: 0 }} />;

/** Absolutely positioned box (px from top-left). */
export const Place: React.FC<{ children: React.ReactNode; x: number; y: number; w?: number; h?: number; center?: boolean; z?: number; style?: React.CSSProperties }> = ({
  children,
  x,
  y,
  w,
  h,
  center,
  z,
  style,
}) => (
  <div style={{ position: "absolute", left: x, top: y, width: w, height: h, transform: center ? "translate(-50%, -50%)" : undefined, zIndex: z, ...style }}>{children}</div>
);
