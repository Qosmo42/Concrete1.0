import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pen,
  Highlighter,
  Type,
  Square,
  Circle,
  Minus,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Download,
  Lock,
} from 'lucide-react';
import { api } from '../services/api.js';
import { getSocket } from '../services/socket.js';
import { decryptJSON, encryptJSON } from '../services/crypto.js';
import { useToast } from '../context/ToastContext.jsx';

const COLORS = ['#0B0D0F', '#1F46E5', '#7C3AED', '#059669', '#EA580C', '#E11D48'];

function renderElement(ctx, el) {
  if (!el || el.decryptError) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.type === 'pen' || el.type === 'highlighter' || el.type === 'eraser') {
    const pts = el.points || [];
    if (pts.length < 1) {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = el.type === 'eraser' ? '#FFFFFF' : el.color || '#0B0D0F';
    ctx.lineWidth = el.type === 'highlighter' ? (el.strokeWidth || 4) * 3.2 : el.strokeWidth || 3;
    ctx.globalAlpha = el.type === 'highlighter' ? 0.28 : 1;

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
    }
    ctx.stroke();
  } else if (el.type === 'line') {
    ctx.strokeStyle = el.color || '#0B0D0F';
    ctx.lineWidth = el.strokeWidth || 3;
    ctx.beginPath();
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();

    // Subtle arrowhead
    const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
    const headLen = 11;
    ctx.beginPath();
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle - Math.PI / 6),
      el.y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle + Math.PI / 6),
      el.y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.stroke();
  } else if (el.type === 'rect') {
    ctx.strokeStyle = el.color || '#0B0D0F';
    ctx.lineWidth = el.strokeWidth || 3;
    ctx.strokeRect(el.x, el.y, el.w, el.h);
  } else if (el.type === 'circle') {
    ctx.strokeStyle = el.color || '#0B0D0F';
    ctx.lineWidth = el.strokeWidth || 3;
    ctx.beginPath();
    ctx.ellipse(
      el.x + el.w / 2,
      el.y + el.h / 2,
      Math.abs(el.w / 2),
      Math.abs(el.h / 2),
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  } else if (el.type === 'text') {
    ctx.fillStyle = el.color || '#0B0D0F';
    ctx.font = `600 ${el.fontSize || 18}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'top';
    const lines = String(el.text || '').split('\n');
    lines.forEach((line, idx) => {
      ctx.fillText(line, el.x, el.y + idx * ((el.fontSize || 18) + 6));
    });
  }

  ctx.restore();
}

export function WhiteboardCanvas({
  roomCode,
  aesKey,
  keyFingerprint,
  e2eeEnabled,
  readOnly = false,
}) {
  const { addToast } = useToast();
  const canvasRef = useRef(null);
  const containerRef = useRef(null);

  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState('#8B5CF6');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [elements, setElements] = useState([]); // Decrypted visual elements
  const [rawElements, setRawElements] = useState([]); // Wire/DB envelopes
  const [redoStack, setRedoStack] = useState([]);
  const [draftElement, setDraftElement] = useState(null);
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState({});
  const [textInput, setTextInput] = useState(null); // { x, y, value }

  const drawingRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });
  const rawElementsRef = useRef([]);

  useEffect(() => {
    rawElementsRef.current = rawElements;
  }, [rawElements]);

  const decodeElement = useCallback(
    async (item) => {
      if (!item?.isEncrypted) return item;
      if (!aesKey) return { ...item, decryptError: true };
      try {
        const plain = await decryptJSON(aesKey, item.ciphertext, item.iv);
        return { ...plain, id: item.id };
      } catch {
        return { ...item, decryptError: true };
      }
    },
    [aesKey]
  );

  const encodeElement = useCallback(
    async (plainEl) => {
      if (!e2eeEnabled || !aesKey) return { ...plainEl, isEncrypted: false };
      const { ciphertext, iv } = await encryptJSON(aesKey, plainEl);
      return {
        id: plainEl.id,
        isEncrypted: true,
        ciphertext,
        iv,
        keyFingerprint,
      };
    },
    [aesKey, e2eeEnabled, keyFingerprint]
  );

  // Load initial whiteboard elements from MongoDB
  useEffect(() => {
    let active = true;
    async function loadBoard() {
      if (!roomCode) return;
      try {
        const data = await api.getWhiteboard(roomCode);
        const list = data.elements || [];
        if (!active) return;
        setRawElements(list);
        const decoded = await Promise.all(list.map(decodeElement));
        if (active) setElements(decoded);
      } catch {
        // ignore
      }
    }
    loadBoard();
    return () => {
      active = false;
    };
  }, [roomCode, decodeElement]);

  // Socket.io live whiteboard sync listeners
  useEffect(() => {
    const sock = getSocket();
    if (!sock || !roomCode) return;

    const onLiveStroke = ({ socketId, stroke }) => {
      setRemoteLiveStrokes((prev) => ({ ...prev, [socketId]: stroke }));
    };

    const onCommit = async ({ socketId, element }) => {
      setRemoteLiveStrokes((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
      setRawElements((prev) => {
        if (prev.some((e) => e.id === element.id)) return prev;
        return [...prev, element];
      });
      const decoded = await decodeElement(element);
      setElements((prev) => {
        if (prev.some((e) => e.id === decoded.id)) return prev;
        return [...prev, decoded];
      });
    };

    const onSynced = async ({ elements: nextRaw }) => {
      setRawElements(nextRaw || []);
      const decoded = await Promise.all((nextRaw || []).map(decodeElement));
      setElements(decoded);
    };

    const onCleared = () => {
      setRawElements([]);
      setElements([]);
      setRedoStack([]);
    };

    sock.on('whiteboard-draw-live', onLiveStroke);
    sock.on('whiteboard-element', onCommit);
    sock.on('whiteboard-synced', onSynced);
    sock.on('whiteboard-cleared', onCleared);

    return () => {
      sock.off('whiteboard-draw-live', onLiveStroke);
      sock.off('whiteboard-element', onCommit);
      sock.off('whiteboard-synced', onSynced);
      sock.off('whiteboard-cleared', onCleared);
    };
  }, [roomCode, decodeElement]);

  // Redraw canvas whenever elements or drafts update
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Subtle studio dot-grid background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    for (let x = 24; x < rect.width; x += 28) {
      for (let y = 24; y < rect.height; y += 28) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    elements.forEach((el) => renderElement(ctx, el));
    Object.values(remoteLiveStrokes).forEach((s) => renderElement(ctx, s));
    if (draftElement) renderElement(ctx, draftElement);
  }, [elements, draftElement, remoteLiveStrokes]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  useEffect(() => {
    const obs = new ResizeObserver(() => redraw());
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, [redraw]);

  const getPointerCoords = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.round(clientX - rect.left),
      y: Math.round(clientY - rect.top),
    };
  };

  const commitElement = async (plainEl) => {
    setElements((prev) => [...prev, plainEl]);
    setRedoStack([]);
    const wireEl = await encodeElement(plainEl);
    setRawElements((prev) => [...prev, wireEl]);
    getSocket()?.emit('whiteboard-commit', { roomCode, element: wireEl });
  };

  const handlePointerDown = (e) => {
    if (readOnly) return;
    const pos = getPointerCoords(e);

    if (tool === 'text') {
      if (textInput?.value.trim()) {
        commitElement({
          id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'text',
          x: textInput.x,
          y: textInput.y,
          text: textInput.value.trim(),
          color,
          fontSize: 18,
        });
      }
      setTextInput({ x: pos.x, y: pos.y, value: '' });
      return;
    }

    drawingRef.current = true;
    startPosRef.current = pos;

    const id = `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      setDraftElement({
        id,
        type: tool,
        color,
        strokeWidth,
        points: [pos],
      });
    } else if (tool === 'line') {
      setDraftElement({
        id,
        type: 'line',
        color,
        strokeWidth,
        x1: pos.x,
        y1: pos.y,
        x2: pos.x,
        y2: pos.y,
      });
    } else if (tool === 'rect' || tool === 'circle') {
      setDraftElement({
        id,
        type: tool,
        color,
        strokeWidth,
        x: pos.x,
        y: pos.y,
        w: 0,
        h: 0,
      });
    }
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || !draftElement) return;
    const pos = getPointerCoords(e);

    let updated = draftElement;
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      updated = { ...draftElement, points: [...draftElement.points, pos] };
    } else if (tool === 'line') {
      updated = { ...draftElement, x2: pos.x, y2: pos.y };
    } else if (tool === 'rect' || tool === 'circle') {
      updated = {
        ...draftElement,
        x: Math.min(startPosRef.current.x, pos.x),
        y: Math.min(startPosRef.current.y, pos.y),
        w: Math.abs(pos.x - startPosRef.current.x),
        h: Math.abs(pos.y - startPosRef.current.y),
      };
    }

    setDraftElement(updated);
    if (!e2eeEnabled) {
      getSocket()?.emit('whiteboard-draw-live', { roomCode, stroke: updated });
    }
  };

  const handlePointerUp = async () => {
    if (!drawingRef.current || !draftElement) return;
    drawingRef.current = false;
    const finalEl = draftElement;
    setDraftElement(null);
    await commitElement(finalEl);
  };

  const submitTextAnnotation = async () => {
    if (!textInput) return;
    if (textInput.value.trim()) {
      await commitElement({
        id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'text',
        x: textInput.x,
        y: textInput.y,
        text: textInput.value.trim(),
        color,
        fontSize: 18,
      });
    }
    setTextInput(null);
  };

  const handleUndo = () => {
    if (elements.length === 0) return;
    const lastVisual = elements[elements.length - 1];
    const lastRaw = rawElements[rawElements.length - 1];
    const nextVisual = elements.slice(0, -1);
    const nextRaw = rawElements.slice(0, -1);

    setElements(nextVisual);
    setRawElements(nextRaw);
    setRedoStack((r) => [...r, { visual: lastVisual, raw: lastRaw }]);
    getSocket()?.emit('whiteboard-sync', { roomCode, elements: nextRaw });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const item = redoStack[redoStack.length - 1];
    const nextVisual = [...elements, item.visual];
    const nextRaw = [...rawElements, item.raw];
    setRedoStack((r) => r.slice(0, -1));
    setElements(nextVisual);
    setRawElements(nextRaw);
    getSocket()?.emit('whiteboard-sync', { roomCode, elements: nextRaw });
  };

  const handleClear = () => {
    setElements([]);
    setRawElements([]);
    setRedoStack([]);
    getSocket()?.emit('whiteboard-clear', { roomCode });
    addToast('Whiteboard cleared for all participants', 'info');
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `huddleup-whiteboard-${roomCode}.png`;
    a.click();
  };

  const tools = [
    { id: 'pen', label: 'Pen', icon: Pen },
    { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
    { id: 'text', label: 'Write Text', icon: Type },
    { id: 'line', label: 'Arrow', icon: Minus },
    { id: 'rect', label: 'Box', icon: Square },
    { id: 'circle', label: 'Circle', icon: Circle },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
  ];

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full rounded-[24px] overflow-hidden bg-white border border-black/10 select-none"
    >
      {/* Floating Whiteboard Toolbar (or Host-Locked Notice) */}
      {readOnly ? (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#0B0D0F]/90 backdrop-blur-md text-white px-4 py-2 rounded-full shadow-lg border border-white/10 text-xs font-semibold">
          <Lock className="w-3.5 h-3.5 text-amber-400" />
          <span>View-only · Host locked whiteboard editing</span>
          <button
            type="button"
            onClick={handleExportPng}
            className="ml-1 p-1.5 rounded-full hover:bg-white/10 text-[#B7F03D] cursor-pointer"
            title="Export PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-[#111118]/95 backdrop-blur-md text-white px-3 py-1.5 rounded-full shadow-lg border border-white/15 max-w-[95%] overflow-x-auto">
        {tools.map((t) => {
          const Icon = t.icon;
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              title={t.label}
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                active ? 'bg-[#8B5CF6] text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <div className="w-px h-5 bg-white/15 mx-1" />

        {/* Colors */}
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
              color === c ? 'scale-125 ring-2 ring-white' : 'opacity-80 hover:opacity-100'
            }`}
            style={{ backgroundColor: c }}
            title={`Color ${c}`}
          />
        ))}

        <div className="w-px h-5 bg-white/15 mx-1" />

        {/* Stroke sizes */}
        {[2, 4, 7].map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => setStrokeWidth(w)}
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
              strokeWidth === w ? 'bg-white/25' : 'hover:bg-white/10'
            }`}
            title={`Stroke ${w}px`}
          >
            <span
              className="rounded-full bg-white"
              style={{ width: w + 3, height: w + 3 }}
            />
          </button>
        ))}

        <div className="w-px h-5 bg-white/15 mx-1" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={elements.length === 0}
          className="p-2 rounded-full hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          title="Undo"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          className="p-2 rounded-full hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          title="Redo"
        >
          <Redo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="p-2 rounded-full hover:bg-rose-500/30 text-rose-300 cursor-pointer"
          title="Clear board"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleExportPng}
          className="p-2 rounded-full hover:bg-white/10 text-[#A3E635] cursor-pointer"
          title="Export PNG"
        >
          <Download className="w-4 h-4" />
        </button>
      </div>
      )}

      {/* E2EE Badge */}
      <div className="absolute bottom-3 right-3 z-10 hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#111118]/90 border border-[#A3E635]/35 text-[#A3E635] text-[11px] font-semibold">
        <Lock className="w-3 h-3" />
        {e2eeEnabled ? 'E2EE Board Sync' : 'Live Board'}
      </div>

      <canvas
        ref={canvasRef}
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={handlePointerUp}
        onTouchStart={handlePointerDown}
        onTouchMove={handlePointerMove}
        onTouchEnd={handlePointerUp}
        className={`w-full h-full touch-none ${
          readOnly
            ? 'cursor-default'
            : tool === 'text'
              ? 'cursor-text'
              : 'cursor-crosshair'
        }`}
      />

      {/* Inline Text Writing Input */}
      {textInput && (
        <div
          className="absolute z-30 flex items-center gap-1.5 bg-white shadow-xl border border-[#1F46E5] rounded-xl p-1.5"
          style={{ left: Math.max(12, textInput.x), top: Math.max(58, textInput.y) }}
        >
          <input
            autoFocus
            type="text"
            value={textInput.value}
            onChange={(e) => setTextInput({ ...textInput, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitTextAnnotation();
              if (e.key === 'Escape') setTextInput(null);
            }}
            placeholder="Write note..."
            className="px-2 py-1 text-sm font-medium focus:outline-none min-w-[160px]"
          />
          <button
            type="button"
            onClick={submitTextAnnotation}
            className="px-2.5 py-1 rounded-lg bg-[#1F46E5] text-white text-xs font-semibold cursor-pointer"
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}
