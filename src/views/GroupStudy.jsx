import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Users,
  Copy,
  Check,
  Pen,
  Eraser,
  Minus,
  MoveUpRight,
  Square,
  Circle,
  Type,
  Undo2,
  Redo2,
  Trash2,
  Maximize2,
  Minimize2,
  UploadCloud,
  FileText,
  ListChecks,
  Trophy,
  Send,
  Loader2,
  X,
  BookOpen,
  Lightbulb,
  Share2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  PEC_STUDY_DATA,
  generateExplanationForQuery,
  getDefaultSemesterForYear,
} from '../data/pecStudyData';
import {
  aiSolveBoard,
  aiRoomSummary,
  createRoom,
  getRoomWsUrl,
} from '../api/client';

const CUSTOM_SUBJECT_VALUE = '__CUSTOM__';

function hasStudyPackFor(code) {
  return Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, code);
}

const CAMPUS_ROOMS = [
  {
    code: 'PEC-4821',
    name: 'PH-101 End-Sem Squad',
    subjectCode: 'PH-101',
    members: ['Parth', 'Aarav', 'Riya'],
    onlineCount: 3,
    seededPdf: {
      id: 'grp-pdf-ph',
      name: 'PH101_Unit2_Maxwell_Notes.pdf',
      pages: 18,
      size: '2.4 MB',
      uploadedBy: 'Aarav',
    },
  },
  {
    code: 'PEC-7319',
    name: 'ES-2305 Circuit Solving',
    subjectCode: 'ES-2305',
    members: ['Aarav', 'Kabir'],
    onlineCount: 2,
    seededPdf: {
      id: 'grp-pdf-es',
      name: 'ES2305_Thevenin_PYQ_Set.pdf',
      pages: 12,
      size: '1.6 MB',
      uploadedBy: 'Kabir',
    },
  },
];

function generateRoomCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `PEC-${num}`;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '1.1 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimatePages(bytes) {
  if (!bytes || bytes <= 0) return 10;
  return Math.max(3, Math.min(120, Math.round(bytes / 95000)));
}

function getTimeLabel() {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return 'Now';
  }
}

function buildInitialMessages() {
  return [];
}

/* ==================== Tab 1: HTML5 Whiteboard ==================== */
const SHAPE_TOOLS = new Set(['line', 'arrow', 'rect', 'ellipse']);

function WhiteboardTab({
  theme,
  subjectCode,
  onAskAiAboutBoard,
  onStrokeComplete,
  onUndoBoard,
  onClearBoard,
  externalStrokes,
  incomingStroke,
}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const textInputRef = useRef(null);
  const isDrawingRef = useRef(false);
  const strokesRef = useRef([]);
  const redoStackRef = useRef([]);
  const committedDraftIdRef = useRef(null);
  const isDarkRef = useRef(theme === 'dark');

  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text'
  const [inkKey, setInkKey] = useState('ink'); // 'ink' | 'terracotta' | 'cobalt' | 'forest'
  const [strokeCount, setStrokeCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [useCssFullscreen, setUseCssFullscreen] = useState(false);
  const [textDraft, setTextDraft] = useState(null); // { x, y, px, py, value, colorKey, color }

  const isDark = theme === 'dark';
  isDarkRef.current = isDark;
  const adaptiveInk = isDark ? '#ECEAE4' : '#191918';

  const colorPalette = useMemo(
    () => [
      { key: 'ink', label: 'Ink', hex: adaptiveInk },
      { key: 'terracotta', label: 'Terracotta', hex: '#C2410C' },
      { key: 'cobalt', label: 'Cobalt', hex: '#2563EB' },
      { key: 'forest', label: 'Forest', hex: '#15803D' },
    ],
    [adaptiveInk]
  );

  function resolveStrokeColor(key) {
    if (key === 'ink') return isDarkRef.current ? '#ECEAE4' : '#191918';
    const found = colorPalette.find((c) => c.key === key);
    return found ? found.hex : isDarkRef.current ? '#ECEAE4' : '#191918';
  }

  function resolveItemPaint(item) {
    return item.colorKey === 'ink'
      ? isDarkRef.current
        ? '#ECEAE4'
        : '#191918'
      : item.color || (isDarkRef.current ? '#ECEAE4' : '#191918');
  }

  function drawStrokeItem(ctx, stroke, width, height) {
    if (!stroke) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stroke.tool === 'text') {
      if (!stroke.point || !stroke.text) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = resolveItemPaint(stroke);
      const fontSize = stroke.fontSize || 16;
      ctx.font = `500 ${fontSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textBaseline = 'top';
      const lines = String(stroke.text).split('\n');
      const x = stroke.point.x * width;
      const y = stroke.point.y * height;
      const lineHeight = fontSize * 1.3;
      lines.forEach((line, idx) => {
        ctx.fillText(line, x, y + idx * lineHeight);
      });
      return;
    }

    if (SHAPE_TOOLS.has(stroke.tool)) {
      if (!stroke.start || !stroke.end) return;
      const x1 = stroke.start.x * width;
      const y1 = stroke.start.y * height;
      const x2 = stroke.end.x * width;
      const y2 = stroke.end.y * height;
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = resolveItemPaint(stroke);
      ctx.lineWidth = stroke.width || 2.5;

      if (stroke.tool === 'line') {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        return;
      }

      if (stroke.tool === 'arrow') {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (len > 4) {
          const angle = Math.atan2(dy, dx);
          const headLen = Math.min(16, Math.max(8, len * 0.25));
          const spread = Math.PI / 6;
          ctx.beginPath();
          ctx.moveTo(
            x2 - headLen * Math.cos(angle - spread),
            y2 - headLen * Math.sin(angle - spread)
          );
          ctx.lineTo(x2, y2);
          ctx.lineTo(
            x2 - headLen * Math.cos(angle + spread),
            y2 - headLen * Math.sin(angle + spread)
          );
          ctx.stroke();
        }
        return;
      }

      if (stroke.tool === 'rect') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1);
        const rh = Math.abs(y2 - y1);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(rx, ry, rw, rh, Math.min(6, rw / 4, rh / 4));
        } else {
          ctx.rect(rx, ry, rw, rh);
        }
        ctx.stroke();
        return;
      }

      if (stroke.tool === 'ellipse') {
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const rx = Math.abs(x2 - x1) / 2;
        const ry = Math.abs(y2 - y1) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }
    }

    if (!stroke.points || stroke.points.length === 0) return;
    ctx.beginPath();
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = stroke.width || 24;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = resolveItemPaint(stroke);
      ctx.lineWidth = stroke.width || 2.5;
    }

    const first = stroke.points[0];
    ctx.moveTo(first.x * width, first.y * height);
    if (stroke.points.length === 1) {
      ctx.lineTo(first.x * width + 0.1, first.y * height + 0.1);
    } else {
      for (let i = 1; i < stroke.points.length; i += 1) {
        const p = stroke.points[i];
        ctx.lineTo(p.x * width, p.y * height);
      }
    }
    ctx.stroke();
  }

  function redrawCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    strokesRef.current.forEach((stroke) => {
      drawStrokeItem(ctx, stroke, width, height);
    });

    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  // Size canvas cleanly to container with HiDPI support across window resize, sidebar collapse & fullscreen
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    function syncSize() {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      redrawCanvas();
    }

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);
    window.addEventListener('resize', syncSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncSize);
    };
  }, [isFullscreen, useCssFullscreen]);

  // Re-render strokes & shapes immediately when theme flips so adaptive ink updates
  useEffect(() => {
    redrawCanvas();
  }, [isDark]);

  // Apply full stroke list sync from WebSocket (initial room_state / undo / clear)
  useEffect(() => {
    if (!externalStrokes) return;
    strokesRef.current = [...externalStrokes.strokes];
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
  }, [externalStrokes]);

  // Apply single incremental stroke from a remote peer over WebSocket
  useEffect(() => {
    if (!incomingStroke?.stroke) return;
    strokesRef.current.push(incomingStroke.stroke);
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
  }, [incomingStroke]);

  // Focus inline floating text editor when opened
  useEffect(() => {
    if (!textDraft) return undefined;
    const id = requestAnimationFrame(() => {
      textInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [textDraft?.x, textDraft?.y]);

  // Track native Fullscreen API changes
  useEffect(() => {
    function onFsChange() {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      const active = fsEl === containerRef.current;
      if (active) {
        setIsFullscreen(true);
        setUseCssFullscreen(false);
      } else if (!useCssFullscreen) {
        setIsFullscreen(false);
      }
    }
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [useCssFullscreen]);

  // Prevent background scrolling when CSS fixed-overlay fullscreen fallback is active
  useEffect(() => {
    if (!useCssFullscreen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [useCssFullscreen]);

  const commitTextDraft = useCallback(
    (draft) => {
      if (!draft) {
        setTextDraft(null);
        return;
      }
      if (draft.id && committedDraftIdRef.current === draft.id) {
        return;
      }
      committedDraftIdRef.current = draft.id || Date.now();
      const clean = (draft.value || '').replace(/\s+$/g, '');
      setTextDraft(null);
      if (!clean.trim()) return;
      const textItem = {
        tool: 'text',
        colorKey: draft.colorKey,
        color: draft.color,
        fontSize: isFullscreen ? 18 : 16,
        point: { x: draft.x, y: draft.y },
        text: clean,
      };
      strokesRef.current.push(textItem);
      redoStackRef.current = [];
      setStrokeCount(strokesRef.current.length);
      setRedoCount(0);
      redrawCanvas();
      if (onStrokeComplete) onStrokeComplete(textItem);
    },
    [isFullscreen, onStrokeComplete]
  );

  const handleUndo = useCallback(() => {
    if (strokesRef.current.length === 0) return;
    const popped = strokesRef.current.pop();
    if (popped) redoStackRef.current.push(popped);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCanvas();
    if (onUndoBoard) onUndoBoard();
  }, [onUndoBoard]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const restored = redoStackRef.current.pop();
    if (!restored) return;
    strokesRef.current.push(restored);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCanvas();
    if (onStrokeComplete) onStrokeComplete(restored);
  }, [onStrokeComplete]);

  const handleClear = useCallback(() => {
    setTextDraft(null);
    strokesRef.current = [];
    redoStackRef.current = [];
    setStrokeCount(0);
    setRedoCount(0);
    redrawCanvas();
    if (onClearBoard) onClearBoard();
  }, [onClearBoard]);

  const exitFullscreen = useCallback(async () => {
    const fsEl =
      document.fullscreenElement || document.webkitFullscreenElement || null;
    if (fsEl) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      } catch {
        // Fallback cleanup below
      }
    }
    setUseCssFullscreen(false);
    setIsFullscreen(false);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
        setUseCssFullscreen(false);
        return;
      }
      if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        setIsFullscreen(true);
        setUseCssFullscreen(false);
        return;
      }
    } catch {
      // Fullscreen API blocked (e.g. iframe/mobile browser) -> fall through to CSS overlay
    }
    setUseCssFullscreen(true);
    setIsFullscreen(true);
  }, [isFullscreen, exitFullscreen]);

  // Keyboard shortcuts: Esc exits fullscreen, Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Shift+Z redo
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        if (textDraft) {
          setTextDraft(null);
          return;
        }
        if (isFullscreen) {
          e.preventDefault();
          exitFullscreen();
        }
        return;
      }

      const target = e.target;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isEditable) return;

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, textDraft, exitFullscreen, handleUndo, handleRedo]);

  function getNormPoint(e) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, px: 0, py: 0, width: 1, height: 1 };
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const px = Math.min(width, Math.max(0, e.clientX - rect.left));
    const py = Math.min(height, Math.max(0, e.clientY - rect.top));
    return {
      x: px / width,
      y: py / height,
      px,
      py,
      width,
      height,
    };
  }

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    if (textDraft) {
      commitTextDraft(textDraft);
      if (tool === 'text') return;
    }

    const pt = getNormPoint(e);
    if (tool === 'text') {
      e.preventDefault();
      const clampedPx = Math.min(Math.max(12, pt.px), Math.max(12, pt.width - 190));
      const clampedPy = Math.min(Math.max(64, pt.py), Math.max(64, pt.height - 64));
      setTextDraft({
        id: Date.now() + Math.random(),
        x: clampedPx / pt.width,
        y: clampedPy / pt.height,
        px: clampedPx,
        py: clampedPy,
        value: '',
        colorKey: inkKey,
        color: resolveStrokeColor(inkKey),
      });
      return;
    }

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors on touch devices
    }

    isDrawingRef.current = true;
    const normPt = { x: pt.x, y: pt.y };

    if (SHAPE_TOOLS.has(tool)) {
      strokesRef.current.push({
        tool,
        colorKey: inkKey,
        color: resolveStrokeColor(inkKey),
        width: 2.5,
        start: normPt,
        end: normPt,
      });
    } else {
      strokesRef.current.push({
        tool,
        colorKey: inkKey,
        color: resolveStrokeColor(inkKey),
        width: tool === 'eraser' ? 24 : 2.6,
        points: [normPt],
      });
    }
    redrawCanvas();
  }

  function handlePointerMove(e) {
    if (!isDrawingRef.current) return;
    const pt = getNormPoint(e);
    const active = strokesRef.current[strokesRef.current.length - 1];
    if (!active) return;
    if (SHAPE_TOOLS.has(active.tool)) {
      active.end = { x: pt.x, y: pt.y };
    } else if (active.points) {
      active.points.push({ x: pt.x, y: pt.y });
    }
    redrawCanvas();
  }

  function handlePointerUp(e) {
    if (!isDrawingRef.current) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore release errors on touch devices
    }
    isDrawingRef.current = false;

    const lastStroke = strokesRef.current[strokesRef.current.length - 1];
    if (lastStroke && SHAPE_TOOLS.has(lastStroke.tool)) {
      const canvas = canvasRef.current;
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas ? canvas.width / dpr : 1;
      const ch = canvas ? canvas.height / dpr : 1;
      const dist = Math.hypot(
        (lastStroke.end.x - lastStroke.start.x) * cw,
        (lastStroke.end.y - lastStroke.start.y) * ch
      );
      if (dist < 3) {
        strokesRef.current.pop();
        redrawCanvas();
        setStrokeCount(strokesRef.current.length);
        return;
      }
    }

    redoStackRef.current = [];
    setRedoCount(0);
    setStrokeCount(strokesRef.current.length);
    if (lastStroke && onStrokeComplete) {
      onStrokeComplete(lastStroke);
    }
  }

  function handleAskAi() {
    if (textDraft) commitTextDraft(textDraft);
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Composite onto an opaque theme-matched background so Gemini Vision reads strokes/text crisply
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ectx = exportCanvas.getContext('2d');
    if (ectx) {
      ectx.fillStyle = isDarkRef.current ? '#191918' : '#FFFFFF';
      ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
      ectx.drawImage(canvas, 0, 0);
    }
    const snapshot = (ectx ? exportCanvas : canvas).toDataURL('image/png');
    onAskAiAboutBoard(snapshot, strokesRef.current.length);
  }

  const toolItems = [
    { id: 'pen', label: 'Pen', Icon: Pen },
    { id: 'eraser', label: 'Eraser', Icon: Eraser },
    { id: 'line', label: 'Line', Icon: Minus },
    { id: 'arrow', label: 'Arrow', Icon: MoveUpRight },
    { id: 'rect', label: 'Rectangle', Icon: Square },
    { id: 'ellipse', label: 'Circle / Ellipse', Icon: Circle },
    { id: 'text', label: 'Text', Icon: Type },
  ];

  const cursorStyle =
    tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair';

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? `${
              useCssFullscreen ? 'fixed inset-0 z-50 h-screen w-screen' : 'relative h-full w-full'
            } overflow-hidden rounded-none border-0 bg-[var(--bg-card)]`
          : 'relative min-h-[460px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]'
      }
      style={{
        backgroundImage: 'radial-gradient(var(--border-strong) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Floating Excalidraw-Style Centered Toolbar */}
      <div className="absolute left-1/2 top-3 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-2 py-1.5 shadow-[0_6px_20px_-8px_rgba(25,25,24,0.16)] backdrop-blur-sm sm:rounded-full sm:px-2.5">
        {toolItems.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (textDraft) commitTextDraft(textDraft);
              setTool(id);
            }}
            title={label}
            aria-label={`${label} tool`}
            aria-pressed={tool === id}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
              tool === id
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        ))}

        <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

        {colorPalette.map((c) => {
          const active = tool !== 'eraser' && inkKey === c.key;
          return (
            <button
              key={c.key}
              type="button"
              title={c.label}
              aria-label={`Color ${c.label}`}
              onClick={() => {
                setInkKey(c.key);
                if (tool === 'eraser') setTool('pen');
              }}
              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-transform ${
                active
                  ? 'scale-110 border-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] hover:scale-105'
              }`}
            >
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{ backgroundColor: c.hex }}
              />
            </button>
          );
        })}

        <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={strokeCount === 0}
          title="Undo (Ctrl+Z)"
          aria-label="Undo last stroke"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={redoCount === 0}
          title="Redo (Ctrl+Y)"
          aria-label="Redo last undone stroke"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleClear}
          disabled={strokeCount === 0}
          title="Clear Board"
          aria-label="Clear board"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Whiteboard'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Subtle empty hint */}
      {strokeCount === 0 && !textDraft && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
          <p className="font-serif text-[16px] text-[var(--text-muted)]">
            Sketch a {subjectCode} circuit, derivation, or diagram here
          </p>
        </div>
      )}

      {/* Inline floating text input for Text tool */}
      {textDraft && (
        <textarea
          ref={textInputRef}
          value={textDraft.value}
          rows={1}
          onChange={(e) => {
            const nextVal = e.target.value;
            setTextDraft((prev) => (prev ? { ...prev, value: nextVal } : null));
          }}
          onBlur={() => commitTextDraft(textDraft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commitTextDraft(textDraft);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setTextDraft(null);
            }
          }}
          placeholder="Type label…"
          style={{
            left: `${textDraft.px}px`,
            top: `${textDraft.py}px`,
            color:
              textDraft.colorKey === 'ink'
                ? isDark
                  ? '#ECEAE4'
                  : '#191918'
                : textDraft.color,
            fontSize: isFullscreen ? '18px' : '16px',
            lineHeight: 1.3,
          }}
          className="absolute z-30 min-w-[140px] max-w-[320px] resize-none rounded-lg border border-[var(--accent)] bg-[var(--bg-card)]/95 px-2 py-1 font-sans font-medium shadow-md outline-none"
        />
      )}

      {/* Real Drawing Canvas (Pointer Events for smooth mouse/pen/touch) */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`block w-full touch-none select-none ${
          isFullscreen ? 'h-full' : 'h-[460px]'
        }`}
        style={{ cursor: cursorStyle }}
      />

      {/* Fullscreen subtle Esc hint */}
      {isFullscreen && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-muted)] sm:block">
          Press Esc to exit fullscreen
        </div>
      )}

      {/* Bottom-right Ask AI about Board CTA */}
      <div className="absolute bottom-3.5 right-3.5 z-20 flex items-center gap-2">
        {strokeCount > 0 && (
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-muted)]">
            {strokeCount} {strokeCount === 1 ? 'item' : 'items'}
          </span>
        )}
        <button
          type="button"
          onClick={handleAskAi}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[12.5px] font-medium text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)]"
        >
          Ask AI about Board
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/* ==================== Tab 2: Shared PDF & Summary ==================== */
function SharedPdfTab({ room, sharedFiles, sharedSummary, onAddFile, firstName }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const hasPack = hasStudyPackFor(room.subjectCode);
  const pack = hasPack ? PEC_STUDY_DATA[room.subjectCode] : null;
  const latestFile = sharedFiles[0];

  function handleFiles(fileList) {
    const file = fileList?.[0];
    if (!file) return;
    onAddFile(
      {
        id: `grp-pdf-${Date.now()}`,
        name: file.name,
        pages: estimatePages(file.size),
        size: formatBytes(file.size),
        uploadedBy: firstName,
      },
      file
    );
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="space-y-5">
      {/* Shared PDF Drop Zone */}
      <div
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer?.files);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
          dragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-card)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-elevated)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.txt,.md"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <UploadCloud className="mb-2 h-5 w-5 text-[var(--accent)]" />
        <p className="font-serif text-[16px] font-medium text-[var(--text-primary)]">
          Drop a shared PDF, notes, or PYQ set for everyone in {room.code}
        </p>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          Supports <span className="font-mono">.pdf, .txt, .md</span> • Updates summary live
        </p>
      </div>

      {/* Shared Files List */}
      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        {sharedFiles.map((file) => (
          <div
            key={file.id}
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <div className="min-w-0">
                <p className="truncate font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
                  {file.name}
                </p>
                <p className="font-mono text-[10.5px] text-[var(--text-muted)]">
                  {file.pages} pages • {file.size} • shared by {file.uploadedBy}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2 py-0.5 text-[10.5px] font-medium text-[var(--success)]">
              Synced
            </span>
          </div>
        ))}
      </div>

      {/* Shared AI Room Summary */}
      <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-serif text-[19px] font-medium text-[var(--text-primary)]">
              Shared AI Room Summary
            </h3>
          </div>
          {latestFile && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
              Grounded in {latestFile.name}
            </span>
          )}
        </div>

        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
          {sharedSummary?.title ||
            pack?.explanation.summary ||
            `Upload a ${room.subjectCode} PDF, lecture slides, or PYQ sheet above to generate a live shared summary for everyone in ${room.code}.`}
        </p>

        {sharedSummary?.bullets?.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            {sharedSummary.bullets.map((b, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        )}

        {(sharedSummary?.keyFormulas?.length || pack?.cheatSheet.formulas?.length) > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(sharedSummary?.keyFormulas?.length
              ? sharedSummary.keyFormulas.slice(0, 4).map((expr, i) => ({
                  label: `Key Formula ${i + 1}`,
                  expr,
                }))
              : pack.cheatSheet.formulas.slice(0, 4)
            ).map((f, i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-3"
              >
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  {f.label}
                </span>
                <p className="mt-1 font-mono text-[12px] font-medium text-[var(--text-primary)]">
                  {f.expr}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/8 p-3.5 text-[12.5px] text-[var(--text-primary)]">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
          <span>
            <strong className="text-[var(--warning)]">Exam Tip: </strong>
            {sharedSummary?.examTip ||
              pack?.explanation.examTip ||
              `Tag @Saarthi in Room Chat with any ${room.subjectCode} topic or drop your syllabus PDF to get grounded page citations.`}
          </span>
        </div>
      </article>
    </div>
  );
}

/* ==================== Tab 3: Group Quiz + Live Leaderboard ==================== */
function GroupQuizTab({
  subjectCode,
  firstName,
  remoteLeaderboard,
  onScoreChange,
  onQuizComplete,
}) {
  const hasPack = hasStudyPackFor(subjectCode);
  const quiz = hasPack ? PEC_STUDY_DATA[subjectCode].quiz : [];
  const [answers, setAnswers] = useState({});
  const [boostSent, setBoostSent] = useState(false);

  const answeredCount = Object.keys(answers).length;
  const myScore = quiz.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
    0
  );
  const finished = quiz.length > 0 && answeredCount === quiz.length;

  useEffect(() => {
    if (answeredCount > 0 && onScoreChange) {
      onScoreChange(myScore);
    }
  }, [myScore, answeredCount, onScoreChange]);

  useEffect(() => {
    if (finished && !boostSent) {
      setBoostSent(true);
      onQuizComplete();
    }
  }, [finished, boostSent, onQuizComplete]);

  const leaderboard = useMemo(() => {
    const scoreMap = new Map([
      ['Aarav', 4],
      ['Riya', 4],
    ]);
    if (Array.isArray(remoteLeaderboard)) {
      remoteLeaderboard.forEach((row) => {
        if (row?.name) scoreMap.set(row.name, Number(row.score || 0));
      });
    }
    scoreMap.set(firstName, myScore);
    return Array.from(scoreMap.entries())
      .map(([name, score]) => ({ name, score, isMe: name === firstName }))
      .sort((a, b) => b.score - a.score || (a.isMe ? -1 : 1));
  }, [firstName, myScore, remoteLeaderboard]);

  if (!hasPack) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center">
        <ListChecks className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
        <h3 className="mt-3 font-serif text-[20px] font-medium text-[var(--text-primary)]">
          No pre-loaded quiz deck for <span className="font-mono">{subjectCode}</span> yet
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Use <span className="font-mono text-[var(--accent)]">@Saarthi</span> in Room Chat for live{' '}
          {subjectCode} practice questions, or generate a live 5-question quiz in AI Study Room.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Live Room Leaderboard */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--warning)]" />
            <h3 className="font-serif text-[17px] font-medium text-[var(--text-primary)]">
              Live Room Leaderboard
            </h3>
          </div>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {answeredCount}/{quiz.length} answered
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {leaderboard.map((row, rank) => (
            <div
              key={row.name}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                row.isMe
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  #{rank + 1}
                </span>
                <span
                  className={`truncate text-[13px] font-medium ${
                    row.isMe ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {row.name}
                  {row.isMe ? ' (you)' : ''}
                </span>
              </div>
              <span className="font-mono text-[12.5px] font-semibold text-[var(--text-primary)]">
                {row.score}/{quiz.length}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 5-Question Quiz */}
      <div className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-[var(--success)]" />
            <h3 className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
              <span className="font-mono text-[13px]">{subjectCode}</span> Group Quiz
            </h3>
          </div>
          {boostSent && (
            <span className="rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/12 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--warning)]">
              +0.10 CGPA Boosted
            </span>
          )}
        </div>

        {quiz.map((q, qIdx) => {
          const picked = answers[qIdx];
          const hasAnswered = picked !== undefined;
          return (
            <div
              key={qIdx}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4"
            >
              <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                <span className="mr-1.5 font-mono text-[11.5px] text-[var(--text-muted)]">
                  {qIdx + 1}.
                </span>
                {q.question}
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const isCorrect = optIdx === q.correctIndex;
                  let style =
                    'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]';
                  if (hasAnswered) {
                    if (isCorrect) {
                      style =
                        'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]';
                    } else if (isPicked) {
                      style = 'border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400';
                    } else {
                      style = 'border-[var(--border-subtle)] bg-[var(--bg-card)]/50 text-[var(--text-muted)]';
                    }
                  }
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[12.5px] font-medium transition-colors ${style}`}
                    >
                      <span>{opt}</span>
                      {hasAnswered && isCorrect && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                      )}
                      {hasAnswered && isPicked && !isCorrect && (
                        <X className="h-3.5 w-3.5 shrink-0 text-red-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasAnswered && (
                <p className="mt-2 text-[12px] text-[var(--text-secondary)]">{q.explanation}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== Main GroupStudy View ==================== */
export default function GroupStudy() {
  const { profile, subjects, theme, boostCgpa, pendingRoomCode, clearPendingRoomCode } = useApp();
  const firstName = (profile.name || 'Parth').trim().split(/\s+/)[0];
  const activeYear = profile.year || '1st Year';
  const activeSemester = profile.semester || getDefaultSemesterForYear(activeYear);
  const studentYear = `${activeYear} (${activeSemester})`;
  const studentBranch = profile.branch || 'CSE';
  const defaultSubjectCode = subjects[0]?.code || 'PH-101';

  // Lobby state
  const [rooms, setRooms] = useState(CAMPUS_ROOMS);
  const [activeRoom, setActiveRoom] = useState(null);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomSubject, setNewRoomSubject] = useState(defaultSubjectCode);
  const [customRoomSubject, setCustomRoomSubject] = useState('');
  const [joinCode, setJoinCode] = useState('');

  // Room workspace state
  const [activeTab, setActiveTab] = useState('whiteboard'); // 'whiteboard' | 'pdf' | 'quiz'
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [sharedFiles, setSharedFiles] = useState([]);
  const [sharedSummary, setSharedSummary] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveMembers, setLiveMembers] = useState([]);
  const [remoteLeaderboard, setRemoteLeaderboard] = useState([]);
  const [externalStrokes, setExternalStrokes] = useState(null);
  const [incomingStroke, setIncomingStroke] = useState(null);

  const chatEndRef = useRef(null);
  const aiTimerRef = useRef(null);
  const copyTimerRef = useRef(null);
  const inviteTimerRef = useRef(null);
  const wsRef = useRef(null);

  useEffect(() => {
    if (
      newRoomSubject !== CUSTOM_SUBJECT_VALUE &&
      subjects.length > 0 &&
      !subjects.some((s) => s.code === newRoomSubject)
    ) {
      setNewRoomSubject(subjects[0].code);
    }
  }, [subjects, newRoomSubject]);

  useEffect(() => {
    return () => {
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (inviteTimerRef.current) clearTimeout(inviteTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore close errors
        }
        wsRef.current = null;
      }
    };
  }, []);

  // Auto-join room if opened via ?room=PEC-XXXX invite link
  useEffect(() => {
    if (!pendingRoomCode) return;
    const match = rooms.find((r) => r.code.toUpperCase() === pendingRoomCode);
    if (match) {
      enterRoom(match);
    } else {
      const invited = {
        code: pendingRoomCode,
        name: `Study Room ${pendingRoomCode}`,
        subjectCode: 'PH-101',
        members: [firstName, 'Aarav'],
        onlineCount: 2,
        seededPdf: {
          id: `grp-pdf-${pendingRoomCode}`,
          name: 'PH101_Shared_Notes.pdf',
          pages: 14,
          size: '1.9 MB',
          uploadedBy: 'Aarav',
        },
      };
      setRooms((prev) => [invited, ...prev]);
      enterRoom(invited);
    }
    clearPendingRoomCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRoomCode]);

  // Connect real-time WebSocket when inside an active room (graceful offline fallback)
  useEffect(() => {
    if (!activeRoom) {
      setWsConnected(false);
      return undefined;
    }

    let closedByUs = false;
    let socket = null;

    try {
      socket = new WebSocket(
        getRoomWsUrl(
          activeRoom.code,
          firstName,
          activeRoom.subjectCode,
          studentYear,
          studentBranch
        )
      );
      wsRef.current = socket;

      socket.onopen = () => {
        if (!closedByUs) setWsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (!payload?.type) return;

          if (payload.type === 'room_state') {
            if (Array.isArray(payload.members) && payload.members.length > 0) {
              setLiveMembers(payload.members);
            }
            if (Array.isArray(payload.strokes) && payload.strokes.length > 0) {
              setExternalStrokes({ version: Date.now(), strokes: payload.strokes });
            }
            if (Array.isArray(payload.messages) && payload.messages.length > 0) {
              setMessages(payload.messages);
            }
            if (Array.isArray(payload.leaderboard)) {
              setRemoteLeaderboard(payload.leaderboard);
            }
            if (payload.shared_summary) {
              setSharedSummary(payload.shared_summary);
            }
          } else if (payload.type === 'members' && Array.isArray(payload.members)) {
            setLiveMembers(payload.members);
          } else if (payload.type === 'draw' && payload.stroke) {
            setIncomingStroke({ id: Date.now() + Math.random(), stroke: payload.stroke });
          } else if (payload.type === 'strokes_sync' && Array.isArray(payload.strokes)) {
            setExternalStrokes({ version: Date.now() + Math.random(), strokes: payload.strokes });
          } else if (payload.type === 'chat' && payload.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message]
            );
          } else if (payload.type === 'ai_reply' && payload.message) {
            setAiThinking(false);
            setMessages((prev) =>
              prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message]
            );
          } else if (payload.type === 'leaderboard' && Array.isArray(payload.leaderboard)) {
            setRemoteLeaderboard(payload.leaderboard);
          } else if (payload.type === 'shared_summary' && payload.summary) {
            setSharedSummary(payload.summary);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onerror = () => {
        if (!closedByUs) setWsConnected(false);
      };

      socket.onclose = () => {
        if (!closedByUs) setWsConnected(false);
        if (wsRef.current === socket) wsRef.current = null;
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      closedByUs = true;
      setWsConnected(false);
      if (socket) {
        try {
          socket.close();
        } catch {
          // Ignore close errors
        }
      }
      if (wsRef.current === socket) wsRef.current = null;
    };
  }, [activeRoom, firstName, studentYear, studentBranch]);

  const sendWs = useCallback((payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, []);

  useEffect(() => {
    if (activeRoom && (messages.length > 0 || aiThinking)) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, aiThinking, activeRoom]);

  function enterRoom(room) {
    setActiveRoom(room);
    setActiveTab('whiteboard');
    setLiveMembers(room.members || [firstName]);
    setRemoteLeaderboard([]);
    setSharedSummary(null);
    setExternalStrokes({ version: Date.now(), strokes: [] });
    setIncomingStroke(null);
    setSharedFiles(
      room.seededPdf
        ? [room.seededPdf]
        : [
            {
              id: `grp-pdf-${room.code}`,
              name: `${room.subjectCode.replace('-', '')}_Shared_Notes.pdf`,
              pages: 14,
              size: '1.8 MB',
              uploadedBy: firstName,
            },
          ]
    );
    setMessages(buildInitialMessages(room));
    setChatInput('');
    setAiThinking(false);
  }

  function handleCreateRoom(e) {
    e.preventDefault();
    const isCustom = newRoomSubject === CUSTOM_SUBJECT_VALUE;
    const resolvedCode = isCustom
      ? customRoomSubject.trim().toUpperCase().replace(/\s+/g, '-')
      : (newRoomSubject || defaultSubjectCode).trim().toUpperCase();
    if (!resolvedCode) return;
    const matchedSubject = subjects.find((s) => s.code.toUpperCase() === resolvedCode);
    const code = generateRoomCode();
    const created = {
      code,
      name: newRoomName.trim() || `${resolvedCode} Study Squad`,
      subjectCode: resolvedCode,
      subjectName: matchedSubject?.name || '',
      members: [firstName, 'Aarav', 'Riya'],
      onlineCount: 3,
      seededPdf: {
        id: `grp-pdf-${code}`,
        name: `${resolvedCode.replace(/[^A-Z0-9]/g, '')}_Shared_Notes.pdf`,
        pages: 16,
        size: '2.1 MB',
        uploadedBy: firstName,
      },
    };
    createRoom({ code, name: created.name, subjectCode: resolvedCode }).catch(() => {});
    setRooms((prev) => [created, ...prev]);
    setNewRoomName('');
    setCustomRoomSubject('');
    enterRoom(created);
  }

  function handleJoinRoom(e) {
    e.preventDefault();
    const normalized = joinCode.trim().toUpperCase();
    if (!normalized) return;
    const match = rooms.find((r) => r.code.toUpperCase() === normalized);
    if (match) {
      enterRoom(match);
      setJoinCode('');
      return;
    }
    const fallbackCode = subjects[0]?.code || 'PH-101';
    const created = {
      code: normalized,
      name: `Study Room ${normalized}`,
      subjectCode: fallbackCode,
      subjectName: subjects[0]?.name || '',
      members: [firstName, 'Aarav'],
      onlineCount: 2,
      seededPdf: {
        id: `grp-pdf-${normalized}`,
        name: `${fallbackCode.replace(/[^A-Z0-9]/g, '')}_Shared_Notes.pdf`,
        pages: 14,
        size: '1.9 MB',
        uploadedBy: 'Aarav',
      },
    };
    setRooms((prev) => [created, ...prev]);
    setJoinCode('');
    enterRoom(created);
  }

  async function handleCopyCode() {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.code);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedCode(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedCode(false), 1800);
  }

  async function handleCopyInvite() {
    if (!activeRoom) return;
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    const inviteUrl = baseUrl
      ? `${baseUrl}?room=${encodeURIComponent(activeRoom.code)}`
      : activeRoom.code;
    const inviteText = `Join my PEC-SAARTHI ${activeRoom.subjectCode} study room "${activeRoom.name}"! Room Code: ${activeRoom.code}\n${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(inviteText);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedInvite(true);
    if (inviteTimerRef.current) clearTimeout(inviteTimerRef.current);
    inviteTimerRef.current = setTimeout(() => setCopiedInvite(false), 1500);
  }

  function handleSendChat(e) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !activeRoom) return;

    const msgObj = {
      id: `m-${Date.now()}`,
      sender: profile.name || firstName,
      role: 'student',
      time: getTimeLabel(),
      text,
    };

    const mentionsAi = /@saarthi/i.test(text);
    setChatInput('');

    // If WebSocket is open, server broadcasts chat + handles @Saarthi AI reply for everyone
    const sentLive = sendWs({
      type: 'chat',
      ...msgObj,
      studentYear,
      studentBranch,
    });
    if (sentLive) {
      if (mentionsAi) setAiThinking(true);
      return;
    }

    // Offline fallback
    setMessages((prev) => [...prev, msgObj]);
    if (mentionsAi) {
      const cleanedQuery = text.replace(/@saarthi/gi, '').trim() || activeRoom.subjectCode;
      setAiThinking(true);
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      aiTimerRef.current = setTimeout(() => {
        if (!hasStudyPackFor(activeRoom.subjectCode)) {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai-${Date.now()}`,
              sender: '@Saarthi',
              role: 'ai',
              time: getTimeLabel(),
              text: `Backend is offline — start the FastAPI server for live ${studentYear} ${studentBranch} @Saarthi replies in ${activeRoom.subjectCode}, or upload your notes in Shared PDF & Summary.`,
            },
          ]);
          setAiThinking(false);
          return;
        }
        const exp = generateExplanationForQuery(
          activeRoom.subjectCode,
          cleanedQuery,
          sharedFiles.map((f) => f.name)
        );
        const firstSec = exp.sections[0];
        const replyText = firstSec?.formula
          ? `${exp.title}: ${firstSec.body} Formula: ${firstSec.formula}`
          : `${exp.title}: ${exp.summary}`;

        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            sender: '@Saarthi',
            role: 'ai',
            time: getTimeLabel(),
            text: replyText,
          },
        ]);
        setAiThinking(false);
      }, 400);
    }
  }

  async function handleAskAiAboutBoard(snapshotUrl, strokeCount) {
    if (!activeRoom) return;
    const roomSubjectCode = activeRoom.subjectCode;
    const pack = hasStudyPackFor(roomSubjectCode) ? PEC_STUDY_DATA[roomSubjectCode] : null;
    setMessages((prev) => [
      ...prev,
      {
        id: `board-u-${Date.now()}`,
        sender: profile.name || firstName,
        role: 'student',
        time: getTimeLabel(),
        text: 'Can @Saarthi review our Whiteboard sketch?',
        boardSnapshot: strokeCount > 0 ? snapshotUrl : null,
      },
    ]);

    if (strokeCount === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: `board-ai-${Date.now()}`,
          sender: '@Saarthi',
          role: 'ai',
          time: getTimeLabel(),
          text: `The board looks blank right now — sketch your ${roomSubjectCode} circuit, vector diagram, or derivation steps and click "Ask AI about Board" again!`,
        },
      ]);
      return;
    }

    setAiThinking(true);
    try {
      const res = await aiSolveBoard({
        subjectCode: roomSubjectCode,
        roomName: activeRoom.name,
        imageDataUrl: snapshotUrl,
        question: 'Review this sketched diagram or derivation and suggest corrections or next steps.',
        studentYear,
        studentBranch,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `board-ai-${Date.now()}`,
          sender: '@Saarthi',
          role: 'ai',
          time: getTimeLabel(),
          text: res?.reply || `Reviewed ${strokeCount} strokes for ${roomSubjectCode}.`,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `board-ai-${Date.now()}`,
          sender: '@Saarthi',
          role: 'ai',
          time: getTimeLabel(),
          text: pack
            ? `Board snapshot captured (${strokeCount} strokes). In ${roomSubjectCode}, verify your key relation (${pack.cheatSheet.formulas[0]?.expr}) and sign conventions. Start FastAPI for live Gemini Vision review.`
            : `Board snapshot captured (${strokeCount} strokes) for ${roomSubjectCode} (${studentYear} ${studentBranch}). Start the FastAPI server for live Gemini Vision review.`,
        },
      ]);
    } finally {
      setAiThinking(false);
    }
  }

  async function handleSharedFileAdded(fileObj, rawFile = null) {
    setSharedFiles((prev) => [fileObj, ...prev]);
    setMessages((prev) => [
      ...prev,
      {
        id: `fmsg-${Date.now()}`,
        sender: '@Saarthi',
        role: 'ai',
        time: getTimeLabel(),
        text: `Indexing "${fileObj.name}" (${fileObj.pages}p) shared by ${fileObj.uploadedBy}...`,
      },
    ]);

    if (!activeRoom) return;
    try {
      const summary = await aiRoomSummary({
        roomCode: activeRoom.code,
        subjectCode: activeRoom.subjectCode,
        file: rawFile,
      });
      if (summary) {
        setSharedSummary(summary);
        sendWs({ type: 'shared_summary', summary });
      }
    } catch {
      // Keep local summary cleanly when offline
    }
  }

  const handleStrokeComplete = useCallback(
    (stroke) => {
      sendWs({ type: 'draw', stroke });
    },
    [sendWs]
  );

  const handleUndoBoard = useCallback(() => {
    sendWs({ type: 'undo_board' });
  }, [sendWs]);

  const handleClearBoard = useCallback(() => {
    sendWs({ type: 'clear_board' });
  }, [sendWs]);

  const handleQuizScoreChange = useCallback(
    (score) => {
      sendWs({ type: 'quiz_score', name: firstName, score });
    },
    [sendWs, firstName]
  );

  const handleGroupQuizComplete = useCallback(() => {
    if (!activeRoom) return;
    boostCgpa(0.1, `${activeRoom.subjectCode} Group Quiz Completed`, activeRoom.subjectCode);
  }, [activeRoom, boostCgpa]);

  /* ==================== MODE A: ROOM LOBBY ==================== */
  if (!activeRoom) {
    return (
      <div className="mx-auto max-w-4xl space-y-8 py-4 pb-12">
        <div>
          <h1 className="font-serif text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Group Study Rooms
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Study together with shared PDFs, a collaborative whiteboard, live group quizzes, and{' '}
            <span className="font-mono text-[var(--accent)]">@Saarthi</span> in chat.
          </p>
        </div>

        {/* 2-Column Lobby Grid */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Create a Study Room */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6"
          >
            <div className="space-y-4">
              <h2 className="font-serif text-[21px] font-medium text-[var(--text-primary)]">
                Create a Study Room
              </h2>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Room Name
                </label>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="e.g., Night-Owl Maxwell Prep"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Subject
                </label>
                <select
                  value={newRoomSubject}
                  onChange={(e) => setNewRoomSubject(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-[13px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                >
                  {subjects.length > 0 ? (
                    subjects.map((sub) => (
                      <option key={sub.code} value={sub.code}>
                        {sub.code} — {sub.name}
                      </option>
                    ))
                  ) : (
                    <option value="PH-101">PH-101 — Engineering Physics</option>
                  )}
                  <option value={CUSTOM_SUBJECT_VALUE}>Custom subject code...</option>
                </select>
                {newRoomSubject === CUSTOM_SUBJECT_VALUE && (
                  <input
                    type="text"
                    value={customRoomSubject}
                    onChange={(e) => setCustomRoomSubject(e.target.value.toUpperCase())}
                    placeholder="e.g., MEN-5001, ECN-3001"
                    maxLength={24}
                    className="mt-2.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-[13px] uppercase tracking-wider text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]"
                  />
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={newRoomSubject === CUSTOM_SUBJECT_VALUE && !customRoomSubject.trim()}
              className="mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Create Room →
            </button>
          </form>

          {/* Join with Room Code */}
          <form
            onSubmit={handleJoinRoom}
            className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6"
          >
            <div className="space-y-4">
              <h2 className="font-serif text-[21px] font-medium text-[var(--text-primary)]">
                Join with Room Code
              </h2>
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                Enter an invite code shared by your PEC hostel wing or study group to jump right
                into the live session.
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Room Code
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g., PEC-4821"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!joinCode.trim()}
              className="mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Join Room
            </button>
          </form>
        </div>

        {/* Active PEC Campus Rooms */}
        <section className="space-y-3">
          <h2 className="font-serif text-[21px] font-medium text-[var(--text-primary)]">
            Active PEC Campus Rooms
          </h2>

          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
            {rooms.map((room) => (
              <button
                key={room.code}
                type="button"
                onClick={() => enterRoom(room)}
                className="group flex w-full flex-col gap-2 px-5 py-4 text-left transition-colors hover:bg-[var(--bg-elevated)]/65 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-serif text-[17px] font-medium text-[var(--text-primary)]">
                      {room.name}
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                      {room.code}
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--accent)]">
                      {room.subjectCode}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {room.members.join(', ')}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                    {room.onlineCount} online
                  </span>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  /* ==================== MODE B: ACTIVE STUDY ROOM ==================== */
  return (
    <div className="space-y-5 pb-4">
      {/* Room Header Bar */}
      <header className="flex flex-col justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveRoom(null)}
            aria-label="Back to Lobby"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Lobby
          </button>

          <h1 className="truncate font-serif text-[22px] font-semibold tracking-tight text-[var(--text-primary)]">
            {activeRoom.name}
          </h1>

          <button
            type="button"
            onClick={handleCopyCode}
            title="Copy room code"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
          >
            {copiedCode ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                <span className="text-[var(--success)]">Copied ✓</span>
              </>
            ) : (
              <>
                {activeRoom.code}
                <Copy className="h-3 w-3" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyInvite}
            title="Copy invite message & link"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
          >
            {copiedInvite ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                <span className="text-[var(--success)]">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3 w-3" />
                <span>Copy Invite</span>
              </>
            )}
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)]">
            <Users className="h-3 w-3 text-[var(--success)]" />
            <span>
              {(liveMembers.length ? liveMembers : activeRoom.members).join(', ')} •{' '}
              <strong className="font-mono font-medium text-[var(--success)]">
                {liveMembers.length || activeRoom.onlineCount} online
              </strong>
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
              wsConnected
                ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                wsConnected ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]'
              }`}
            />
            {wsConnected ? 'Live Sync' : 'Local'}
          </span>
        </div>

        {/* 3-Tab Segmented Control */}
        <div className="inline-flex max-w-full shrink-0 self-start overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 xl:self-auto">
          {[
            { id: 'whiteboard', label: 'Whiteboard' },
            { id: 'pdf', label: 'Shared PDF & Summary' },
            { id: 'quiz', label: 'Group Quiz' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left/Center Workspace (8 cols) */}
        <div className="min-w-0 lg:col-span-8">
          {activeTab === 'whiteboard' && (
            <WhiteboardTab
              theme={theme}
              subjectCode={activeRoom.subjectCode}
              onAskAiAboutBoard={handleAskAiAboutBoard}
              onStrokeComplete={handleStrokeComplete}
              onUndoBoard={handleUndoBoard}
              onClearBoard={handleClearBoard}
              externalStrokes={externalStrokes}
              incomingStroke={incomingStroke}
            />
          )}
          {activeTab === 'pdf' && (
            <SharedPdfTab
              room={activeRoom}
              sharedFiles={sharedFiles}
              sharedSummary={sharedSummary}
              onAddFile={handleSharedFileAdded}
              firstName={firstName}
            />
          )}
          {activeTab === 'quiz' && (
            <GroupQuizTab
              key={activeRoom.code}
              subjectCode={activeRoom.subjectCode}
              firstName={firstName}
              remoteLeaderboard={remoteLeaderboard}
              onScoreChange={handleQuizScoreChange}
              onQuizComplete={handleGroupQuizComplete}
            />
          )}
        </div>

        {/* Right Panel: Room Chat + @Saarthi (4 cols) */}
        <aside className="flex h-[520px] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] lg:col-span-4 lg:h-auto lg:max-h-[600px] lg:min-h-[460px]">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 className="font-serif text-[17px] font-medium text-[var(--text-primary)]">
              Room Chat
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--success)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
              {activeRoom.onlineCount} online
            </span>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
            {messages.length === 0 && !aiThinking && (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center px-4 text-center">
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                  No messages yet
                </p>
                <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                  Start chatting with your group or tag{' '}
                  <span className="font-mono text-[var(--accent)]">@Saarthi</span> with a doubt.
                </p>
              </div>
            )}
            {messages.map((msg) => {
              const isAi = msg.role === 'ai';
              return (
                <div
                  key={msg.id}
                  className={
                    isAi
                      ? 'rounded-r-xl border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2.5'
                      : 'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-3 py-2'
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11.5px] font-semibold ${
                        isAi ? 'font-mono text-[var(--accent)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {isAi ? '@Saarthi • AI Assistant' : msg.sender}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {msg.time}
                    </span>
                  </div>

                  {msg.boardSnapshot && (
                    <img
                      src={msg.boardSnapshot}
                      alt="Whiteboard snapshot"
                      className="mt-2 max-h-28 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] object-contain"
                    />
                  )}

                  <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                    {msg.text}
                  </p>
                </div>
              );
            })}

            {aiThinking && (
              <div className="flex items-center gap-2 rounded-r-xl border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] font-medium text-[var(--accent)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                @Saarthi is thinking...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSendChat}
            className="flex shrink-0 items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Message room or type @Saarthi..."
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
