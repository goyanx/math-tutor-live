import { describe, expect, it } from "vitest";
import { parseDerivationJson, runDerivation } from "../server/openrouter.ts";
import { executeTool } from "../server/tools.ts";
import { testConfig } from "./helpers.ts";

describe("OpenRouter derivation tool", () => {
  it("parses structured LaTeX steps from the reasoning model", () => {
    const parsed = parseDerivationJson(
      JSON.stringify({
        problem: "Find E_n",
        notation: "hbar",
        firstWrongLine: null,
        feedback: "Good start",
        spokenSummary: "Energy grows with n squared.",
        steps: [{ title: "Quantize k", latex: "k_n = n\\pi / L", explanation: "From $\\psi(L)=0$." }],
      }),
      "fallback",
    );
    expect(parsed.derivation.steps[0].latex).toContain("k_n");
    expect(parsed.derivation.source).toBe("openrouter");
  });

  it("calls OpenRouter with the configured model and returns steps", async () => {
    const calls: Array<{ url: string; body: unknown; auth: string | null }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body)),
        auth: headers.get("Authorization"),
      });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  problem: "Infinite well",
                  notation: "Griffiths",
                  firstWrongLine: null,
                  feedback: "Next impose the walls.",
                  spokenSummary: "Set psi to zero at the walls.",
                  steps: [
                    {
                      title: "Boundary conditions",
                      latex: "\\psi(0)=\\psi(L)=0",
                      explanation: "Infinite walls.",
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const config = await testConfig({
      openrouterApiKey: "or-test-key",
      openrouterModel: "test/reasoner",
      mockAi: false,
    });
    const result = await runDerivation(
      config,
      { problem: "particle in a box", mode: "next_step" },
      fetchImpl,
    );
    expect(result.mocked).toBe(false);
    expect(result.derivation.steps[0].latex).toContain("psi");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/chat/completions");
    expect(calls[0].auth).toBe("Bearer or-test-key");
    expect((calls[0].body as { model: string }).model).toBe("test/reasoner");
  });

  it("executeTool derive_step uses the mocked OpenRouter path", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  problem: "box",
                  spokenSummary: "ok",
                  feedback: "ok",
                  steps: [{ title: "E_n", latex: "E_n = n^2", explanation: "done" }],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    const config = await testConfig({ openrouterApiKey: "or-test", mockAi: false });
    const result = await executeTool(config, "derive_step", { problem: "box" }, {}, fetchImpl);
    expect(result.ok).toBe(true);
    expect(result.derivation?.steps[0].title).toBe("E_n");
  });

  it("falls back to the particle-in-a-box mock when the key is missing", async () => {
    const config = await testConfig({ openrouterApiKey: "" });
    const result = await runDerivation(config, { problem: "anything", mode: "full" });
    expect(result.mocked).toBe(true);
    expect(result.derivation.steps.length).toBeGreaterThan(3);
    expect(result.derivation.steps.some((s) => s.latex.includes("E_n"))).toBe(true);
  });
});
