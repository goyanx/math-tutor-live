import { describe, expect, it } from "vitest";
import { eigen2x2, evalExpr, oscillatorPsi, particlePsi } from "../src/tutor/plots.ts";

describe("plot math helpers", () => {
  it("evaluates particle-in-a-box wavefunctions", () => {
    expect(particlePsi(1, 1, 0)).toBeCloseTo(0);
    expect(particlePsi(1, 1, 0.5)).toBeGreaterThan(1);
  });

  it("evaluates a ground-state oscillator that peaks at the origin", () => {
    expect(oscillatorPsi(0, 0)).toBeGreaterThan(oscillatorPsi(0, 2));
  });

  it("finds eigenvectors of a diagonal matrix", () => {
    const e = eigen2x2(2, 0, 0, 3);
    expect(e.values).toEqual([3, 2]);
  });

  it("parses a generic expression", () => {
    expect(evalExpr("sin(n*pi*x/L)", { n: 1, x: 0.5, L: 1 })).toBeCloseTo(1);
  });
});
