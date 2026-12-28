import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.ts";
import { LIVE_TOOLS, executeTool } from "../server/tools.ts";
import { testConfig } from "./helpers.ts";

const REQUIRED = [
  "point_at",
  "highlight_region",
  "pose_step",
  "evaluate_answer",
  "give_hint",
  "lock_full_solution",
  "demo_write",
  "demo_erase",
  "show_plot",
  "sympy_check",
  "switch_page",
  "open_textbook",
  "new_practice_problem",
  "track_topic",
];

describe("hands-on tool handlers", () => {
  it("declares every hands-on GPT-Live tool", () => {
    const names = LIVE_TOOLS.map((t) => t.name);
    for (const name of REQUIRED) expect(names).toContain(name);
  });

  it("returns pointing and highlight UI payloads", async () => {
    const config = await testConfig();
    const point = await executeTool(config, "point_at", { lineIndex: 2, style: "circle", label: "here" });
    expect(point.ok).toBe(true);
    expect(point.ui.action).toBe("point_at");
    expect(point.ui.lineIndex).toBe(2);
    const hi = await executeTool(config, "highlight_region", { x: 10, y: 20, w: 80, h: 24, style: "underline" });
    expect(hi.ui.style).toBe("underline");
  });

  it("poses a blank step, blocks early hints, then evaluates an answer", async () => {
    const config = await testConfig();
    const posed = await executeTool(config, "pose_step", {
      prompt: "What is kL?",
      latex: "\\square",
      expected: "n pi",
      hints: ["sine zeros", "n pi"],
    });
    expect(posed.ui.lockFullSolution).toBe(true);
    expect(posed.ui.step.expected).toBe("n pi");

    const blocked = await executeTool(config, "give_hint", {}, { attempts: 0, paused: false });
    expect(blocked.ok).toBe(false);

    const hint = await executeTool(config, "give_hint", {}, { attempts: 1, paused: false });
    expect(hint.ok).toBe(true);
    expect(hint.ui.level).toBe(1);

    const wrong = await executeTool(config, "evaluate_answer", { answer: "0", expected: "n*pi" });
    expect(wrong.correct).toBe(false);
    const right = await executeTool(config, "evaluate_answer", { answer: "n*pi", expected: "n*pi" });
    expect(right.correct).toBe(true);
  });

  it("opens plot presets and tracks weak topics", async () => {
    const config = await testConfig();
    for (const preset of ["particle_in_box", "harmonic_oscillator", "matrix_eigen", "generic"]) {
      const result = await executeTool(config, "show_plot", { preset });
      expect(result.ui.preset).toBe(preset);
    }
    const tracked = await executeTool(config, "track_topic", {
      topic: "square well",
      outcome: "incorrect",
      note: "n=0",
    });
    expect(tracked.progress.topics[0].weak).toBe(true);
    const practice = await executeTool(config, "new_practice_problem", { topic: "linear algebra" });
    expect(practice.problem.prompt).toBeTruthy();
  });

  it("exposes tool execution over HTTP", async () => {
    const config = await testConfig();
    const app = await createApp({ config });
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/tools/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "demo_write", arguments: { latex: "kL=n pi" } }),
      });
      const body = (await res.json()) as { ui: { action: string; latex: string } };
      expect(body.ui.action).toBe("demo_write");
      expect(body.ui.latex).toContain("kL");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });
});
