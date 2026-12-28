import type { Annotation, Page, Point, Stroke } from "../types";

export function uid(prefix = "id"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function emptyPage(): Page {
  return { id: uid("page"), strokes: [], annotations: [] };
}

export function strokeWidth(base: number, pressure: number, pointerType: string, tool: "pen" | "eraser" = "pen"): number {
  if (tool === "eraser") return Math.max(16, base * 8);
  const p = pointerType === "mouse" ? 0.5 : Math.min(1, Math.max(0.05, pressure || 0.5));
  return Math.max(1.2, base * (0.35 + p * 1.3));
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (!stroke.points.length) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (stroke.tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = stroke.color;
  }
  const pts = stroke.points;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.fillStyle = stroke.tool === "eraser" ? "rgba(0,0,0,1)" : stroke.color;
    ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    ctx.beginPath();
    ctx.lineWidth = stroke.width * (0.7 + ((a.p + b.p) / 2) * 0.6);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

let inkLayer: HTMLCanvasElement | null = null;

function getInkLayer(width: number, height: number): HTMLCanvasElement {
  if (!inkLayer) inkLayer = document.createElement("canvas");
  if (inkLayer.width !== width || inkLayer.height !== height) {
    inkLayer.width = width;
    inkLayer.height = height;
  }
  return inkLayer;
}

export function redrawBoard(
  canvas: HTMLCanvasElement,
  page: Page,
  live?: Stroke | null,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.width / dpr;
  const cssH = canvas.height / dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#f7f1e3";
  ctx.fillRect(0, 0, cssW, cssH);
  drawGrid(ctx, cssW, cssH);

  const ink = getInkLayer(canvas.width, canvas.height);
  const ictx = ink.getContext("2d");
  if (!ictx) return;
  ictx.setTransform(1, 0, 0, 1, 0, 0);
  ictx.clearRect(0, 0, ink.width, ink.height);
  ictx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const stroke of page.strokes) drawStroke(ictx, stroke);
  if (live) drawStroke(ictx, live);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(ink, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function drawAnnotations(canvas: HTMLCanvasElement, annotations: Annotation[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const ann of annotations) {
    ctx.save();
    ctx.font = "600 16px 'IBM Plex Sans', sans-serif";
    const label =
      ann.kind === "check" ? `✓ ${ann.text}` : ann.kind === "cross" ? `✗ ${ann.text}` : ann.text;
    const pad = 8;
    const w = Math.min(280, ctx.measureText(label).width + pad * 2);
    ctx.fillStyle = ann.kind === "check" ? "rgba(46, 125, 80, 0.92)" : "rgba(28, 58, 92, 0.9)";
    roundRect(ctx, ann.x, ann.y, w, 28, 6);
    ctx.fill();
    ctx.fillStyle = "#f7f1e3";
    ctx.fillText(label, ann.x + pad, ann.y + 19, 264);
    ctx.restore();
  }
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(90, 70, 40, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 32; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 32; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function placeAnnotation(
  page: Page,
  kind: Annotation["kind"],
  text: string,
  canvas: HTMLCanvasElement,
): Annotation {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;
  const marginX = Math.max(16, w - 300);
  const used = page.annotations.length;
  return {
    id: uid("ann"),
    kind,
    text,
    x: marginX,
    y: Math.min(h - 40, 16 + used * 36),
  };
}

export function canvasPoint(canvas: HTMLCanvasElement, ev: PointerEvent): Point {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ev.clientX - rect.left,
    y: ev.clientY - rect.top,
    p: ev.pressure,
  };
}

export function snapshotCanvas(board: HTMLCanvasElement, overlay: HTMLCanvasElement): string {
  const out = document.createElement("canvas");
  out.width = board.width;
  out.height = board.height;
  const ctx = out.getContext("2d");
  if (!ctx) return board.toDataURL("image/png");
  ctx.drawImage(board, 0, 0);
  ctx.drawImage(overlay, 0, 0);
  return out.toDataURL("image/png");
}

export function seedDemoInk(page: Page): Page {
  const strokes: Stroke[] = [];
  const write = (pts: Array<[number, number]>, width = 2.3) => {
    strokes.push({
      id: uid("ink"),
      tool: "pen",
      color: "#1b2430",
      width,
      points: pts.map(([x, y]) => ({ x, y, p: 0.55 })),
    });
  };
  // Sketch of a student's infinite-well notes: title, well, ψ(0)=ψ(L)=0, guess n=0.
  write([[46, 52], [70, 48], [96, 54], [128, 47], [168, 53], [214, 46], [268, 52], [320, 48]]);
  write([[52, 96], [52, 210], [52, 250]]);
  write([[52, 250], [168, 250], [292, 250]]);
  write([[292, 250], [292, 210], [292, 96]]);
  write([[70, 150], [110, 128], [150, 168], [190, 128], [230, 168], [270, 140]]);
  write([[48, 292], [78, 286], [96, 300], [128, 288], [150, 302]]);
  write([[168, 290], [196, 286], [214, 304], [248, 288], [276, 300]]);
  write([[48, 340], [86, 332], [120, 344], [168, 334], [210, 342], [248, 336]]);
  write([[48, 384], [70, 378], [92, 390], [92, 390], [118, 376], [140, 388]]);
  write([[168, 380], [196, 392], [224, 378]]);
  return { ...page, strokes };
}
