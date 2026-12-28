import { describe, expect, it } from "vitest";
import { extractLatexBlocks, renderLatex, renderMixedMarkdown } from "../server/latex.ts";

describe("LaTeX rendering", () => {
  it("renders a particle-in-a-box energy formula with KaTeX", () => {
    const result = renderLatex("E_n=\\frac{n^{2}\\pi^{2}\\hbar^{2}}{2mL^{2}}", true);
    expect(result.ok).toBe(true);
    expect(result.html).toContain("katex");
    expect(result.html).toContain("frac");
  });

  it("returns a readable error for broken TeX", () => {
    const result = renderLatex("\\frac{1}{", true);
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.html).toContain("latex-error");
  });

  it("renders mixed prose and math", () => {
    const html = renderMixedMarkdown("The walls require $\\psi(0)=0$ and $$E_n \\propto n^2$$.");
    expect(html).toContain("katex");
    expect(html).toContain("walls require");
  });

  it("extracts display blocks", () => {
    expect(extractLatexBlocks("see $$a^2+b^2=c^2$$ please")).toEqual(["a^2+b^2=c^2"]);
  });

  it("renders inline math inside a step title", () => {
    const html = renderMixedMarkdown("Boundary condition at $x=0$");
    expect(html).toContain("katex");
    expect(html).not.toContain("$x=0$");
  });
});
