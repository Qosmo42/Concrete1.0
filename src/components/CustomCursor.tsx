import { useEffect, useRef, useState } from "react";

const CLICKABLE_SELECTOR = [
  "a",
  "button",
  "[role='button']",
  "[data-cursor='pointer']",
  "input",
  "select",
  "textarea",
  ".stay-card",
].join(",");

export default function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const [isFinePointer, setIsFinePointer] = useState(false);
  const [isRecMode, setIsRecMode] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setIsFinePointer(mq.matches);
    const params = new URLSearchParams(window.location.search);
    setIsRecMode(params.has("rec"));

    const onChange = (e: MediaQueryListEvent) => setIsFinePointer(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!isFinePointer) return;

    const handleMove = (e: PointerEvent) => {
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      }
      if (!visible) setVisible(true);
      const target = e.target as HTMLElement | null;
      setHovered(Boolean(target && target.closest(CLICKABLE_SELECTOR)));
    };

    const handleDown = () => setPressed(true);
    const handleUp = () => setPressed(false);
    const handleLeave = () => setVisible(false);

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerdown", handleDown, { passive: true });
    window.addEventListener("pointerup", handleUp, { passive: true });
    document.addEventListener("mouseleave", handleLeave);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      document.removeEventListener("mouseleave", handleLeave);
    };
  }, [isFinePointer, visible]);

  if (!isFinePointer) return null;

  const size = isRecMode
    ? pressed
      ? 62
      : hovered
        ? 58
        : 50
    : pressed
      ? 44
      : hovered
        ? 38
        : 26;

  const borderWidth = pressed ? (isRecMode ? 7 : 5) : 0;
  const bgColor = pressed
    ? "transparent"
    : hovered
      ? "rgba(72, 62, 68, 0.35)"
      : "rgba(72, 62, 68, 0.55)";

  return (
    <div
      ref={dotRef}
      aria-hidden="true"
      className="fixed top-0 left-0 pointer-events-none rounded-full"
      style={{
        zIndex: 9999,
        width: `${size}px`,
        height: `${size}px`,
        marginLeft: `${-size / 2}px`,
        marginTop: `${-size / 2}px`,
        backgroundColor: bgColor,
        border: borderWidth ? `${borderWidth}px solid rgba(20, 16, 18, 0.9)` : "0px solid transparent",
        opacity: visible ? 1 : 0,
        transition:
          "width 0.25s var(--out), height 0.25s var(--out), margin 0.25s var(--out), background-color 0.25s var(--out), border 0.25s var(--out), opacity 0.2s ease",
        willChange: "transform, width, height",
      }}
    />
  );
}
