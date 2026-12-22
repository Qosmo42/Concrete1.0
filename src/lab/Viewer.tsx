"use client";
import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { CUSTOM, type Design } from "@/lib/design";
import type { Views } from "@/lib/store";
import { usePlatform, useT } from "@/ui/platform";
import type { ProductScene } from "./ProductScene";

export type ViewerHandle = { views: () => Promise<Views> };
/** Draaibare weergave van een bewaard ontwerp. Per product één 3D-scène, zodat wisselen tussen ontwerpen snel is. */
export function Viewer({ design, fallback, ref }: { design: Design; fallback?: string; ref?: Ref<ViewerHandle> }) {
  const cv = useRef<HTMLDivElement>(null), sc = useRef<ProductScene | null>(null), pf = usePlatform(), { t } = useT(), [on, setOn] = useState<string | null>(null), cur = useRef(design);
  useEffect(() => { cur.current = design; void sc.current?.setDesign(design); }, [design]);
  useEffect(() => {
    const host = cv.current!, canvas = document.createElement("canvas"); let dead = false, g: ProductScene | null = null;
    if (!canvas.getContext("webgl2")) return;
    const own = document.createElement("canvas"); host.append(own);
    import("./ProductScene").then(async ({ ProductScene }) => {
      if (dead) return;
      g = new ProductScene(own, design.product, { flags: (c) => pf.asset(`flags/${c}.svg`) });
      await g.setDesign(cur.current); await g.load(pf.asset(`models/${CUSTOM[design.product].model}.glb`));
      if (dead) return; sc.current = g; await g.setDesign(cur.current); g.turntable(true); setOn(design.product);
    }).catch(() => {});
    return () => { dead = true; sc.current = null; g?.dispose(); own.remove(); };
  }, [design.product]); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({ views: async () => { const g = sc.current; return g ? { front: await g.snapshot("front", 420), thumb: await g.snapshot("thumb", 420), back: await g.snapshot("back", 420) } : { front: fallback }; } }), [fallback]);
  const keys = (e: KeyboardEvent) => { const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key]; if (k) { e.preventDefault(); sc.current?.rotate(k[0], k[1]); } };
  const ready = on === design.product;
  return <div className="vw" role="application" tabIndex={0} aria-label={`${design.name || CUSTOM[design.product].one.nl}. ${t.on360}`} onKeyDown={keys} data-ready={ready || undefined}>
    {!ready && fallback && <img src={fallback} alt="" />}{/* eslint-disable-line @next/next/no-img-element */}
    <div ref={cv} className="vw-c" style={{ opacity: ready ? 1 : 0 }} />{ready && <span>{t.on360}</span>}</div>;
}
