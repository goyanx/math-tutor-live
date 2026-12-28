/**
 * Miniature port of the Demerzel point-cloud sphere.
 * Orb adapted from goyanx/demerzel-chat (web/ws/orb-sphere.js).
 */

const POINT_COUNT = 620;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const PERSPECTIVE = 2.6;
const DEPTH_STRENGTH = 0.75;

type Projected = { x: number; y: number; z: number; scale: number };

function buildPoints(count: number): Float32Array {
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * i;
    points[i * 3] = Math.cos(theta) * radius;
    points[i * 3 + 1] = y;
    points[i * 3 + 2] = Math.sin(theta) * radius;
  }
  return points;
}

export class OrbSphere {
  private canvas: HTMLCanvasElement;
  private hueSource: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private points: Float32Array;
  private projected: Projected[];
  private frame: number | null = null;
  private phase = 0;
  private tilt = 0;
  private level = 0;
  private target = 0;
  private rgb: [number, number, number] = [139, 125, 255];
  private lastHue = "";
  private reduced: boolean;
  private w = 0;
  private h = 0;
  private onResize: () => void;

  constructor(canvas: HTMLCanvasElement, hueSource: HTMLElement) {
    this.canvas = canvas;
    this.hueSource = hueSource;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.points = buildPoints(POINT_COUNT);
    this.projected = Array.from({ length: POINT_COUNT }, () => ({ x: 0, y: 0, z: 0, scale: 0 }));
    this.reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.onResize = () => this.resize();
    window.addEventListener("resize", this.onResize);
    this.resize();
  }

  private resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
  }

  setLevel(level: number) {
    this.target = Math.min(1, Math.max(0, level || 0));
  }

  start() {
    if (this.frame !== null) return;
    const tick = () => {
      this.frame = requestAnimationFrame(tick);
      this.draw();
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  destroy() {
    this.stop();
    window.removeEventListener("resize", this.onResize);
  }

  private syncHue() {
    const raw = getComputedStyle(this.hueSource).getPropertyValue("--glow").trim();
    if (!raw || raw === this.lastHue) return;
    this.lastHue = raw;
    try {
      const probe = document.createElement("canvas");
      probe.width = probe.height = 1;
      const pctx = probe.getContext("2d", { willReadFrequently: true });
      if (!pctx) return;
      pctx.fillStyle = raw;
      pctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
      this.rgb = [r, g, b];
    } catch {
      /* keep previous color */
    }
  }

  private draw() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    if (!w || !h) return;
    this.syncHue();
    const k = this.target > this.level ? 0.35 : 0.12;
    this.level += (this.target - this.level) * k;
    const level = this.level;
    const speed = this.reduced ? 0.0008 : 0.0016 + level * 0.004;
    this.phase += speed;
    this.tilt = Math.sin(this.phase * 0.6) * 0.22;
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.34 * (1 + level * 0.06);
    const cos = Math.cos(this.phase);
    const sin = Math.sin(this.phase);
    const cosT = Math.cos(this.tilt);
    const sinT = Math.sin(this.tilt);
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < POINT_COUNT; i++) {
      const px = this.points[i * 3];
      const py = this.points[i * 3 + 1];
      const pz = this.points[i * 3 + 2];
      let x = px * cos + pz * sin;
      let z = -px * sin + pz * cos;
      const y = py * cosT - z * sinT;
      z = py * sinT + z * cosT;
      const wobble = 1 + level * 0.18 * Math.sin(this.phase * 6 + py * 7 + px * 3);
      const scale = PERSPECTIVE / (PERSPECTIVE - z * DEPTH_STRENGTH);
      const p = this.projected[i];
      p.x = cx + x * wobble * radius * scale;
      p.y = cy + y * wobble * radius * scale;
      p.z = z;
      p.scale = scale;
    }
    this.projected.sort((a, b) => a.z - b.z);
    const [r, g, b] = this.rgb;
    for (let i = 0; i < POINT_COUNT; i++) {
      const p = this.projected[i];
      const depth = (p.z + 1) / 2;
      const alpha = (0.14 + depth * 0.6) * (0.8 + level * 0.4);
      const size = (0.35 + p.scale * 1.15) * (1 + level * 0.8);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
