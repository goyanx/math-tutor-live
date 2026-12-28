import { afterEach, describe, expect, it } from "vitest";
import { executeTool } from "../server/tools.ts";
import { callSympy, resetSympyWorker } from "../server/sympy.ts";
import { testConfig } from "./helpers.ts";

afterEach(() => {
  resetSympyWorker();
});

describe("SymPy sidecar wrapper", () => {
  it("checks algebraic equivalence when Python and SymPy are installed", async () => {
    const ping = await callSympy({ op: "ping" });
    if (!ping.available) {
      expect(ping.message).toMatch(/SymPy is unavailable/);
      return;
    }
    expect(ping.ok).toBe(true);
    const eq = await callSympy({ op: "equiv", left: "x**2 - 1", right: "(x-1)*(x+1)" });
    expect(eq.ok).toBe(true);
    expect(eq.equal).toBe(true);
    const simp = await callSympy({ op: "simplify", expr: "sin(x)**2 + cos(x)**2" });
    expect(simp.result).toBe("1");
    const solved = await callSympy({ op: "solve", expr: "x**2 - 4", var: "x" });
    expect(solved.solutions?.sort()).toEqual(["-2", "2"]);
    const deriv = await callSympy({ op: "diff", expr: "x**3", var: "x" });
    expect(deriv.result).toBe("3*x**2");
  });

  it("degrades gracefully when the Python binary is missing", async () => {
    resetSympyWorker();
    const prev = process.env.PYTHON_BIN;
    process.env.PYTHON_BIN = "python-does-not-exist-mtl";
    try {
      const result = await callSympy({ op: "ping" });
      expect(result.available).toBe(false);
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/pip install -r requirements.txt/);
    } finally {
      process.env.PYTHON_BIN = prev;
      resetSympyWorker();
    }
  });

  it("sympy_check tool returns a structured result", async () => {
    const config = await testConfig();
    const result = await executeTool(config, "sympy_check", {
      op: "equiv",
      left: "2+2",
      right: "4",
    });
    if (result.available) {
      expect(result.equal).toBe(true);
    } else {
      expect(result.message).toMatch(/SymPy/);
    }
  });
});
