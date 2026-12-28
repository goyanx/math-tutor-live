import type { Point, Stroke } from "../types";
import { TUTOR_INK, uid } from "./engine";

type Glyph = Array<Array<[number, number]>>;

const G: Record<string, Glyph> = {
  "0": [[[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9], [0.2, 0.1]]],
  "1": [[[0.35, 0.25], [0.55, 0.1], [0.55, 0.9]], [[0.3, 0.9], [0.8, 0.9]]],
  "2": [[[0.2, 0.25], [0.5, 0.1], [0.8, 0.25], [0.2, 0.9], [0.85, 0.9]]],
  "3": [[[0.2, 0.15], [0.8, 0.15], [0.45, 0.5], [0.8, 0.85], [0.2, 0.85]]],
  n: [[[0.2, 0.9], [0.2, 0.35], [0.55, 0.35], [0.75, 0.55], [0.75, 0.9]]],
  k: [[[0.25, 0.1], [0.25, 0.9]], [[0.25, 0.55], [0.75, 0.3]], [[0.4, 0.5], [0.8, 0.9]]],
  L: [[[0.25, 0.1], [0.25, 0.9], [0.8, 0.9]]],
  E: [[[0.75, 0.1], [0.25, 0.1], [0.25, 0.9], [0.75, 0.9]], [[0.25, 0.5], [0.65, 0.5]]],
  x: [[[0.2, 0.3], [0.8, 0.9]], [[0.8, 0.3], [0.2, 0.9]]],
  "=": [[[0.15, 0.4], [0.85, 0.4]], [[0.15, 0.65], [0.85, 0.65]]],
  "+": [[[0.5, 0.2], [0.5, 0.8]], [[0.2, 0.5], [0.8, 0.5]]],
  "-": [[[0.2, 0.5], [0.8, 0.5]]],
  "(": [[[0.65, 0.1], [0.35, 0.5], [0.65, 0.9]]],
  ")": [[[0.35, 0.1], [0.65, 0.5], [0.35, 0.9]]],
  p: [[[0.25, 0.35], [0.25, 1.05]], [[0.25, 0.4], [0.7, 0.4], [0.7, 0.75], [0.25, 0.75]]],
  i: [[[0.5, 0.35], [0.5, 0.9]], [[0.5, 0.18], [0.52, 0.2]]],
  s: [[[0.7, 0.4], [0.3, 0.4], [0.3, 0.6], [0.7, 0.65], [0.7, 0.9], [0.3, 0.9]]],
  h: [[[0.25, 0.1], [0.25, 0.9]], [[0.25, 0.45], [0.7, 0.4], [0.7, 0.9]]],
  a: [[[0.7, 0.4], [0.35, 0.4], [0.3, 0.9], [0.7, 0.9], [0.7, 0.4]]],
  m: [[[0.15, 0.9], [0.15, 0.4], [0.4, 0.4], [0.45, 0.9]], [[0.45, 0.45], [0.75, 0.4], [0.8, 0.9]]],
  " ": [],
};

export function latexToPlain(latex: string): string {
  return latex
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1)/($2)")
    .replace(/\\hbar/g, "h")
    .replace(/\\pi/g, "pi")
    .replace(/\\psi/g, "psi")
    .replace(/\\/g, "")
    .replace(/[{}$]/g, "")
    .replace(/_/g, "")
    .replace(/\^/g, "")
    .trim();
}

export function strokesForText(text: string, originX: number, originY: number, scale = 28): Stroke[] {
  const strokes: Stroke[] = [];
  let x = originX;
  for (const ch of text) {
    const glyph = G[ch] ?? G[ch.toLowerCase()] ?? [[[0.2, 0.2], [0.8, 0.8]]];
    for (const poly of glyph) {
      const points: Point[] = poly.map(([gx, gy]) => ({
        x: x + gx * scale,
        y: originY + gy * scale,
        p: 0.6,
      }));
      if (points.length) {
        strokes.push({
          id: uid("demo"),
          tool: "pen",
          color: TUTOR_INK,
          width: 2.4,
          points,
          demo: true,
        });
      }
    }
    x += scale * 0.85;
  }
  return strokes;
}

export function flattenStrokePoints(strokes: Stroke[]): Point[] {
  return strokes.flatMap((s) => s.points);
}
