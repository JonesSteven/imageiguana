"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Full-screen editor for drawing markup (rectangles, ellipses, arrows,
 * freehand) over an image. On "Attach", the annotations are burned into a
 * copy of the image at its native resolution and handed back as a Blob —
 * the caller uploads it and stages it as a "markup" reference so the prompt
 * engine can tell the model what the shapes mean.
 */

type Tool = "rect" | "ellipse" | "arrow" | "pen";

interface Point {
  x: number;
  y: number;
}

/** One drawn annotation, in natural-image pixel coordinates. */
interface Shape {
  tool: Tool;
  color: string;
  /** rect/ellipse/arrow: [start, end]. pen: the full path. */
  points: Point[];
}

const TOOLS: { id: Tool; icon: string; title: string }[] = [
  { id: "rect", icon: "▭", title: "Rectangle — mark a region" },
  { id: "ellipse", icon: "◯", title: "Ellipse — circle something" },
  { id: "arrow", icon: "↗", title: "Arrow — point at something" },
  { id: "pen", icon: "✎", title: "Freehand — draw anything" },
];

const COLORS: { value: string; name: string }[] = [
  { value: "#ef4444", name: "red" },
  { value: "#eab308", name: "yellow" },
  { value: "#22c55e", name: "green" },
  { value: "#06b6d4", name: "cyan" },
  { value: "#d946ef", name: "magenta" },
];

/** Keep uploads comfortably under the server's 15 MB limit. */
const MAX_UPLOAD_BYTES = 14 * 1024 * 1024;

function toBlobAsync(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Stroke width that stays visually consistent across image resolutions. */
function strokeWidthFor(w: number, h: number): number {
  return Math.max(3, Math.round(Math.min(w, h) / 160));
}

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, strokeWidth: number) {
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const [a, b = a] = [shape.points[0], shape.points[shape.points.length - 1]];
  switch (shape.tool) {
    case "rect":
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      break;
    case "ellipse":
      ctx.beginPath();
      ctx.ellipse(
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        Math.abs(b.x - a.x) / 2,
        Math.abs(b.y - a.y) / 2,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      break;
    case "arrow": {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = strokeWidth * 4;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - head * Math.cos(angle - Math.PI / 6), b.y - head * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - head * Math.cos(angle + Math.PI / 6), b.y - head * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
      break;
    }
    case "pen":
      ctx.beginPath();
      ctx.moveTo(shape.points[0].x, shape.points[0].y);
      for (const p of shape.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      break;
  }
}

export function MarkupEditor({
  src,
  title,
  onDone,
  onClose,
}: {
  src: string;
  /** Shown in the header so the user knows which image they're annotating. */
  title?: string;
  /** Upload/stage the annotated copy; resolve true to close the editor. */
  onDone: (blob: Blob, note: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tool, setTool] = useState<Tool>("rect");
  const [color, setColor] = useState(COLORS[0].value);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [redoStack, setRedoStack] = useState<Shape[]>([]);
  const [note, setNote] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // The shape being drawn right now; kept in a ref so pointermove doesn't
  // re-render React on every event — the canvas is redrawn imperatively.
  const draftRef = useRef<Shape | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setLoadError(true);
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [src]);

  /** Redraw the on-screen canvas: image, committed shapes, then the draft. */
  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = canvas.width / image.naturalWidth;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, 0, 0);
    const width = strokeWidthFor(image.naturalWidth, image.naturalHeight);
    for (const s of shapes) drawShape(ctx, s, width);
    if (draftRef.current) drawShape(ctx, draftRef.current, width);
  }, [image, shapes]);

  // Size the canvas to fit the stage (and re-fit when the window resizes).
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas || !image) return;
    const fit = () => {
      const scale = Math.min(
        stage.clientWidth / image.naturalWidth,
        stage.clientHeight / image.naturalHeight,
        1
      );
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(image.naturalWidth * scale));
      const h = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      render();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [image, render]);

  useEffect(() => {
    render();
  }, [render]);

  /** Pointer position in natural-image coordinates, clamped to the image. */
  const toImagePoint = useCallback(
    (e: { clientX: number; clientY: number }): Point | null => {
      const canvas = canvasRef.current;
      if (!canvas || !image) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const x = ((e.clientX - rect.left) / rect.width) * image.naturalWidth;
      const y = ((e.clientY - rect.top) / rect.height) * image.naturalHeight;
      return {
        x: Math.min(Math.max(x, 0), image.naturalWidth),
        y: Math.min(Math.max(y, 0), image.naturalHeight),
      };
    },
    [image]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const p = toImagePoint(e);
      if (!p) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      draftRef.current = { tool, color, points: [p] };
      render();
    },
    [tool, color, toImagePoint, render]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const draft = draftRef.current;
      const p = toImagePoint(e);
      if (!draft || !p) return;
      if (draft.tool === "pen") draft.points.push(p);
      else draft.points = [draft.points[0], p];
      render();
    },
    [toImagePoint, render]
  );

  const onPointerUp = useCallback(() => {
    const draft = draftRef.current;
    draftRef.current = null;
    if (!draft) return;
    const [a, b = a] = [draft.points[0], draft.points[draft.points.length - 1]];
    // Ignore accidental clicks that drew nothing visible.
    const minSpan = image ? strokeWidthFor(image.naturalWidth, image.naturalHeight) : 3;
    if (draft.tool !== "pen" && Math.abs(b.x - a.x) < minSpan && Math.abs(b.y - a.y) < minSpan) {
      render();
      return;
    }
    if (draft.tool === "pen" && draft.points.length < 2) {
      render();
      return;
    }
    setShapes((prev) => [...prev, draft]);
    setRedoStack([]);
  }, [image, render]);

  const undo = useCallback(() => {
    setShapes((prev) => {
      if (prev.length === 0) return prev;
      setRedoStack((redo) => [...redo, prev[prev.length - 1]]);
      return prev.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      setShapes((s) => [...s, prev[prev.length - 1]]);
      return prev.slice(0, -1);
    });
  }, []);

  const close = useCallback(() => {
    if (shapes.length > 0 && !window.confirm("Discard the markup you drew?")) return;
    onClose();
  }, [shapes.length, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === "Escape") {
        (e.target as HTMLElement | null)?.blur?.();
        close();
      } else if (!inField && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, undo, redo]);

  /** Burn the shapes into a full-resolution copy and hand it to the caller. */
  const attach = useCallback(async () => {
    if (!image || shapes.length === 0 || attaching) return;
    setAttaching(true);
    setAttachError(null);
    try {
      const w = image.naturalWidth;
      const h = image.naturalHeight;
      const compose = (cw: number, ch: number) => {
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no-2d-context");
        ctx.setTransform(cw / w, 0, 0, ch / h, 0, 0);
        ctx.drawImage(image, 0, 0, w, h);
        const width = strokeWidthFor(w, h);
        for (const s of shapes) drawShape(ctx, s, width);
        return canvas;
      };
      // PNG keeps the lines crisp on small images; large photos go JPEG to
      // stay well under the upload limit.
      const usePng = w * h <= 4_000_000;
      let blob = await toBlobAsync(compose(w, h), usePng ? "image/png" : "image/jpeg", 0.92);
      if (blob && blob.size > MAX_UPLOAD_BYTES && usePng) {
        blob = await toBlobAsync(compose(w, h), "image/jpeg", 0.92);
      }
      if (blob && blob.size > MAX_UPLOAD_BYTES) {
        const scale = 3072 / Math.max(w, h);
        blob = await toBlobAsync(
          compose(Math.round(w * scale), Math.round(h * scale)),
          "image/jpeg",
          0.85
        );
      }
      if (!blob) throw new Error("export-failed");
      const ok = await onDone(blob, note.trim());
      if (ok) onClose();
      else setAttachError("Could not attach the marked-up image — try again");
    } catch {
      setAttachError("Could not export the marked-up image");
    } finally {
      setAttaching(false);
    }
  }, [image, shapes, note, attaching, onDone, onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col p-4 gap-3">
      <div className="flex items-center justify-between gap-3 text-sm text-neutral-300">
        <span className="truncate">
          ✏️ Mark up{title ? ` — ${title}` : ""}{" "}
          <span className="text-neutral-500">
            draw where the change should go, then describe it in the note below or in your prompt
          </span>
        </span>
        <button onClick={close} className="underline hover:text-white shrink-0">
          Close
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-neutral-700 overflow-hidden">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTool(t.id)}
              title={t.title}
              className={`px-3 py-1.5 text-sm transition-colors ${
                tool === t.id
                  ? "bg-emerald-500 text-neutral-950 font-semibold"
                  : "text-neutral-300 hover:bg-neutral-800"
              }`}
            >
              {t.icon}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c.value}
              onClick={() => setColor(c.value)}
              title={c.name}
              style={{ backgroundColor: c.value }}
              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                color === c.value ? "border-white scale-110" : "border-transparent"
              }`}
            />
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button
            onClick={undo}
            disabled={shapes.length === 0}
            title="Undo (Ctrl+Z)"
            className="px-2 py-1 rounded-md border border-neutral-700 text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            ↶
          </button>
          <button
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            className="px-2 py-1 rounded-md border border-neutral-700 text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            ↷
          </button>
          <button
            onClick={() => {
              setShapes([]);
              setRedoStack([]);
            }}
            disabled={shapes.length === 0}
            className="px-2 py-1 rounded-md border border-neutral-700 text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </div>

      <div ref={stageRef} className="flex-1 min-h-0 flex items-center justify-center">
        {loadError ? (
          <p className="text-sm text-red-300">Could not load the image.</p>
        ) : !image ? (
          <p className="text-sm text-neutral-500 animate-pulse">Loading image…</p>
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="touch-none cursor-crosshair rounded-lg border border-neutral-800 max-w-full max-h-full"
          />
        )}
      </div>

      {attachError && <p className="text-sm text-red-300">{attachError}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What the markup means (e.g. “put a birthday cake inside the red rectangle”)"
          title="Sent to the model alongside the marked-up image — with this filled in, no prompt text is needed"
          className="flex-1 min-w-64 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
        />
        <button
          onClick={attach}
          disabled={!image || shapes.length === 0 || attaching}
          title={
            shapes.length === 0
              ? "Draw at least one shape first"
              : "Attach the marked-up image to the composer, then describe the edit in your prompt"
          }
          className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:hover:bg-emerald-500 text-neutral-950 font-semibold text-sm transition-colors"
        >
          {attaching ? "Attaching…" : "Attach to prompt"}
        </button>
      </div>
    </div>
  );
}
