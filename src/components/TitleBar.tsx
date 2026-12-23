import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Copy, Minus, Square, X } from 'lucide-react';
import { colors } from '../theme';

type DesktopUI = NonNullable<Window['platinum']>;

export function TitleBar() {
  const ui = (window as any).platinum as DesktopUI | undefined;
  const [maximized, setMaximized] = useState(false);
  const dragRef = useRef<{
    dragging: boolean;
    /** The window position IPC has resolved; until then targets are meaningless. */
    ready: boolean;
    startScreenX: number;
    startScreenY: number;
    winX: number;
    winY: number;
    targetX: number;
    targetY: number;
    currentX: number;
    currentY: number;
    vx: number;
    vy: number;
    raf: number;
  } | null>(null);

  useEffect(() => {
    if (!ui) return;
    void ui.window.isMaximized().then(setMaximized);
    const off = ui.window.onMaximizeChange(setMaximized);
    return () => {
      off();
    };
  }, [ui]);

  useEffect(() => {
    return () => {
      const d = dragRef.current;
      if (d?.raf) cancelAnimationFrame(d.raf);
      dragRef.current = null;
    };
  }, []);

  if (!ui) return null;

  const startDrag = (e: any) => {
    if (maximized) return;
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    // The RN adapter rewrites className into a data-ui attribute, so a class
    // selector never matches — the token has to be queried as an attribute.
    if (target?.closest?.('[data-ui~="no-drag"]')) return;
    if (e.detail > 1) return; // double-click handled separately

    const state = {
      dragging: true,
      ready: false,
      startScreenX: e.screenX as number,
      startScreenY: e.screenY as number,
      winX: 0,
      winY: 0,
      targetX: 0,
      targetY: 0,
      currentX: 0,
      currentY: 0,
      vx: 0,
      vy: 0,
      raf: 0,
    };
    dragRef.current = state;

    const detach = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
    };

    const animate = () => {
      const d = dragRef.current;
      if (!d || d !== state || !d.ready) return;

      // Springy / jelly motion: slight overshoot and soft settle.
      const stiffness = d.dragging ? 0.22 : 0.18;
      const damping = d.dragging ? 0.72 : 0.78;

      const ax = (d.targetX - d.currentX) * stiffness;
      const ay = (d.targetY - d.currentY) * stiffness;
      d.vx = (d.vx + ax) * damping;
      d.vy = (d.vy + ay) * damping;
      d.currentX += d.vx;
      d.currentY += d.vy;

      void ui.window.setPosition(Math.round(d.currentX), Math.round(d.currentY));

      const dx = Math.abs(d.targetX - d.currentX);
      const dy = Math.abs(d.targetY - d.currentY);
      const speed = Math.abs(d.vx) + Math.abs(d.vy);
      const settled = !d.dragging && dx < 0.4 && dy < 0.4 && speed < 0.15;

      if (settled) {
        void ui.window.setPosition(Math.round(d.targetX), Math.round(d.targetY));
        d.raf = 0;
        if (!d.dragging) dragRef.current = null;
        return;
      }
      d.raf = requestAnimationFrame(animate);
    };

    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d !== state || !d.dragging || !d.ready) return;
      d.targetX = d.winX + (ev.screenX - d.startScreenX);
      d.targetY = d.winY + (ev.screenY - d.startScreenY);
      if (!d.raf) d.raf = requestAnimationFrame(animate);
    };

    const onUp = () => {
      detach();
      const d = dragRef.current;
      if (!d || d !== state) return;
      d.dragging = false;
      // The position may still be in flight; animate() starts once it lands.
      if (d.ready && !d.raf) d.raf = requestAnimationFrame(animate);
    };

    // Listeners go on before the IPC round-trip: a quick click can release the
    // pointer while we still don't know where the window sits.
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onUp);

    void ui.window.getPosition().then(([winX, winY]) => {
      if (dragRef.current !== state) return;
      state.winX = winX;
      state.winY = winY;
      state.targetX = winX;
      state.targetY = winY;
      state.currentX = winX;
      state.currentY = winY;
      state.ready = true;
      if (!state.dragging) {
        // Released before we knew the position: the window never moved.
        dragRef.current = null;
        return;
      }
      if (!state.raf) state.raf = requestAnimationFrame(animate);
    });
  };

  const onTitleClick = (e: any) => {
    // react-native-web drops onDoubleClick, so the second click is detected
    // here. Buttons inside the bar are excluded: their own action already ran.
    if (e.detail !== 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('[data-ui~="no-drag"]')) return;
    void ui.window.toggleMaximize();
  };

  return (
    <View
      className="titlebar"
      onPointerDown={startDrag}
      onClick={onTitleClick}
      style={{ cursor: maximized ? 'default' : 'grab' } as any}
    >
      <Text style={{ color: colors.textDim, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 }}>Platinum</Text>
      <View className="titlebar-actions no-drag">
        <Pressable className="win-btn no-drag" onPress={() => ui.window.minimize()}>
          <Minus size={13} />
        </Pressable>
        <Pressable className="win-btn no-drag" onPress={() => ui.window.toggleMaximize()}>
          {maximized ? <Copy size={11} /> : <Square size={11} />}
        </Pressable>
        <Pressable className="win-btn win-btn-close no-drag" onPress={() => ui.window.close()}>
          <X size={14} />
        </Pressable>
      </View>
    </View>
  );
}
