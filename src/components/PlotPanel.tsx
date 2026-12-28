import { useEffect, useMemo, useRef, useState } from "react";
import type { PlotState } from "../types";
import { eigen2x2, evalExpr, linspace, oscillatorPsi, particlePsi } from "../tutor/plots";

type Props = {
  plot: PlotState;
  onChange: (plot: PlotState) => void;
  onClose: () => void;
};

export function PlotPanel({ plot, onChange, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plotRef = useRef(plot);
  plotRef.current = plot;
  const [n, setN] = useState(plot.params.n ?? 1);
  const [L, setL] = useState(plot.params.L ?? 1);
  const [omega, setOmega] = useState(plot.params.omega ?? 1);
  const [matrix, setMatrix] = useState({
    a: plot.params.a ?? 2,
    b: plot.params.b ?? 1,
    c: plot.params.c ?? 1,
    d: plot.params.d ?? 2,
  });
  const [generic, setGeneric] = useState({
    expression: plot.expression || "sin(n*pi*x/L)",
    n: plot.params.n ?? 2,
    L: plot.params.L ?? 1,
  });

  const eigen = useMemo(() => eigen2x2(matrix.a, matrix.b, matrix.c, matrix.d), [matrix]);

  useEffect(() => {
    onChange({
      ...plotRef.current,
      expression: generic.expression,
      params: { n, L, omega, ...matrix },
    });
  }, [n, L, omega, matrix, generic.expression, onChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#1b2531";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#46586c";
    ctx.beginPath();
    ctx.moveTo(30, h / 2);
    ctx.lineTo(w - 10, h / 2);
    ctx.moveTo(40, 10);
    ctx.lineTo(40, h - 10);
    ctx.stroke();

    const drawSeries = (xs: number[], ys: number[], color: string, x0: number, x1: number, yScale: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      xs.forEach((x, i) => {
        const px = 40 + ((x - x0) / (x1 - x0)) * (w - 60);
        const py = h / 2 - ys[i] * yScale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    };

    if (plot.preset === "particle_in_box") {
      const xs = linspace(0, L, 200);
      drawSeries(xs, xs.map((x) => particlePsi(n, L, x)), "#7dd3fc", 0, L, 42);
      drawSeries(xs, xs.map((x) => particlePsi(n, L, x) ** 2), "#fbbf24", 0, L, 36);
    } else if (plot.preset === "harmonic_oscillator") {
      const xs = linspace(-4, 4, 240);
      drawSeries(xs, xs.map((x) => oscillatorPsi(n, x * Math.sqrt(omega))), "#86efac", -4, 4, 50);
    } else if (plot.preset === "matrix_eigen") {
      const scale = 50;
      const cx = w / 2;
      const cy = h / 2;
      const drawVec = (v: [number, number], color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + v[0] * scale, cy - v[1] * scale);
        ctx.stroke();
      };
      drawVec([1, 0], "#64748b");
      drawVec([0, 1], "#64748b");
      drawVec(eigen.vectors[0], "#f97316");
      drawVec(eigen.vectors[1], "#38bdf8");
    } else {
      const xs = linspace(0, generic.L, 200);
      const ys = xs.map((x) => {
        try {
          return evalExpr(generic.expression, { x, n: generic.n, L: generic.L, pi: Math.PI });
        } catch {
          return 0;
        }
      });
      drawSeries(xs, ys, "#c4b5fd", 0, generic.L, 40);
    }
  }, [plot.preset, n, L, omega, eigen, generic]);

  return (
    <div className="plot-panel">
      <div className="row">
        <strong>Plot: {plot.preset.replace(/_/g, " ")}</strong>
        <button onClick={onClose}>Close plot</button>
      </div>
      <canvas ref={canvasRef} width={420} height={160} className="plot-canvas" />
      {plot.preset === "particle_in_box" && (
        <div className="sliders">
          <label>n = {n}<input type="range" min={1} max={6} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
          <label>L = {L.toFixed(2)}<input type="range" min={0.5} max={2} step={0.05} value={L} onChange={(e) => setL(Number(e.target.value))} /></label>
          <p className="muted">Blue: ψₙ(x). Gold: |ψₙ|².</p>
        </div>
      )}
      {plot.preset === "harmonic_oscillator" && (
        <div className="sliders">
          <label>n = {n}<input type="range" min={0} max={5} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
          <label>ω = {omega.toFixed(2)}<input type="range" min={0.4} max={2} step={0.05} value={omega} onChange={(e) => setOmega(Number(e.target.value))} /></label>
        </div>
      )}
      {plot.preset === "matrix_eigen" && (
        <div className="matrix-edit">
          {(["a", "b", "c", "d"] as const).map((k) => (
            <label key={k}>
              {k}
              <input
                type="number"
                value={matrix[k]}
                onChange={(e) => setMatrix((m) => ({ ...m, [k]: Number(e.target.value) }))}
              />
            </label>
          ))}
          <p className="muted">
            λ ≈ {eigen.values[0].toFixed(2)}, {eigen.values[1].toFixed(2)}
          </p>
        </div>
      )}
      {plot.preset === "generic" && (
        <div className="sliders">
          <label>
            f(x)
            <input value={generic.expression} onChange={(e) => setGeneric((g) => ({ ...g, expression: e.target.value }))} />
          </label>
          <label>n = {generic.n}<input type="range" min={1} max={6} value={generic.n} onChange={(e) => setGeneric((g) => ({ ...g, n: Number(e.target.value) }))} /></label>
          <label>L = {generic.L.toFixed(2)}<input type="range" min={0.5} max={2} step={0.05} value={generic.L} onChange={(e) => setGeneric((g) => ({ ...g, L: Number(e.target.value) }))} /></label>
        </div>
      )}
    </div>
  );
}
