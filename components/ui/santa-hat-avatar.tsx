"use client";
import { useAnimate } from "motion/react";
import { useEffect } from "react";
import { avatars, useExplorer } from "@/hooks/use-explorer";

export function SantaHatAvatar({ large = false }: { large?: boolean }) {
  const { avatar, festive } = useExplorer();
  const [hat, animate] = useAnimate<SVGSVGElement>();
  useEffect(() => {
    const node = hat.current;
    if (!festive || !node || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const drop = animate(node,
      { y: [-24, 0], x: [5, 0], rotate: [35, -10], opacity: [0, 1] },
      { type: "spring", stiffness: 230, damping: 12 });
    return () => { drop.stop(); };
  }, [animate, festive, hat]);
  return <span className={`santa-avatar${large ? " large-avatar" : ""}`} aria-hidden="true">
    {avatars[avatar]}
    {festive && <svg ref={hat} viewBox="0 0 42 30" className="santa-hat">
      <path d="M6 22c3-3 6-8 9-13 6-9 15-7 21 6l-7-2 2 9Z" fill="#af3641" stroke="#792831" strokeWidth="1.3"/>
      <path d="M7 22c6-3 13-5 23-4 3 0 4 6 0 7L9 29c-4 0-6-5-2-7Z" fill="#fff4e0"/><circle cx="36" cy="16" r="4.5" fill="#fff4e0"/>
    </svg>}
  </span>;
}
