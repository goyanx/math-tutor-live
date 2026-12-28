import type { AppConfig } from "./config.ts";
import { mathpixToLatex } from "./mathpix.ts";
import { runDerivation, type DeriveRequest } from "./openrouter.ts";
import { listTextbooks } from "./pdf.ts";
import { generatePracticeProblem } from "./practice.ts";
import { loadProgress, trackTopic } from "./progress.ts";
import { retrieveChunks } from "./retrieval.ts";
import { callSympy, normalizeAnswer } from "./sympy.ts";

const UI_TOOLS = [
  "point_at",
  "highlight_region",
  "clear_highlights",
  "pose_step",
  "evaluate_answer",
  "give_hint",
  "lock_full_solution",
  "demo_write",
  "demo_erase",
  "show_plot",
  "close_plot",
  "sympy_check",
  "switch_page",
  "open_textbook",
  "new_practice_problem",
  "track_topic",
] as const;

export const LIVE_TOOLS = [
  {
    type: "function",
    name: "derive_step",
    description:
      "Produce rigorous LaTeX derivation steps for the tutor pane. Prefer next_step. Use mode=full only after the student asked and the full solution is unlocked.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        problem: { type: "string" },
        mode: { type: "string", enum: ["next_step", "full"] },
        userWork: { type: "string" },
        textbookQuery: { type: "string" },
      },
      required: ["problem"],
    },
  },
  {
    type: "function",
    name: "check_work",
    description:
      "Check handwritten steps. Identify the first wrong line and return lineIndex / stroke group ids so you can point at that line.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        problem: { type: "string" },
        userWork: { type: "string" },
        textbookQuery: { type: "string" },
      },
      required: ["problem"],
    },
  },
  {
    type: "function",
    name: "search_textbook",
    description: "Retrieve textbook excerpts so the tutor can match the book's problem and notation.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    type: "function",
    name: "annotate_board",
    description: "Place a short formula, hint, or check-mark in the margin without covering student ink.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        kind: { type: "string", enum: ["formula", "hint", "check", "cross"] },
        text: { type: "string" },
        placement: { type: "string", enum: ["margin", "below", "near_last"] },
      },
      required: ["kind", "text"],
    },
  },
  {
    type: "function",
    name: "point_at",
    description:
      "Point at a handwritten line or board location with a circle or arrow. Coordinates are board CSS pixels. You may pass lineIndex or strokeIndex from check_work.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        style: { type: "string", enum: ["circle", "arrow"] },
        label: { type: "string" },
        lineIndex: { type: "number" },
        strokeIndex: { type: "number" },
      },
    },
  },
  {
    type: "function",
    name: "highlight_region",
    description: "Underline, circle, or highlight a rectangular region or a handwritten line on the canvas.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        w: { type: "number" },
        h: { type: "number" },
        style: { type: "string", enum: ["underline", "highlight", "circle"] },
        lineIndex: { type: "number" },
        strokeIndex: { type: "number" },
        label: { type: "string" },
      },
    },
  },
  {
    type: "function",
    name: "clear_highlights",
    description: "Clear pointing and highlight marks from the board.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "pose_step",
    description:
      "Show a fill-in-the-blank step in the KaTeX pane and mark an answer zone on the canvas. Wait for the student before revealing the blank.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        prompt: { type: "string" },
        latex: { type: "string", description: "LaTeX containing \\square for the blank." },
        expected: { type: "string" },
        hints: { type: "array", items: { type: "string" } },
      },
      required: ["prompt", "expected"],
    },
  },
  {
    type: "function",
    name: "evaluate_answer",
    description: "Check the student's typed or handwritten answer for the current blank step, using SymPy when possible.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        answer: { type: "string" },
        expected: { type: "string" },
      },
    },
  },
  {
    type: "function",
    name: "give_hint",
    description: "Give the next graduated hint. Only after a wrong attempt or a pause.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        level: { type: "number" },
        force: { type: "boolean" },
      },
    },
  },
  {
    type: "function",
    name: "lock_full_solution",
    description: "Lock or unlock the Full solution button. Unlock only after an attempt or when the student insists.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        locked: { type: "boolean" },
      },
      required: ["locked"],
    },
  },
  {
    type: "function",
    name: "demo_write",
    description: "Write a short expression on the board in tutor ink as animated strokes, then ask the student to redo it.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        latex: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
      },
      required: ["latex"],
    },
  },
  {
    type: "function",
    name: "demo_erase",
    description: "Erase the tutor demonstration ink and prompt the student to redo the expression.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "show_plot",
    description:
      "Open an interactive plot. Presets: particle_in_box, harmonic_oscillator, matrix_eigen, generic.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        preset: { type: "string", enum: ["particle_in_box", "harmonic_oscillator", "matrix_eigen", "generic"] },
        expression: { type: "string" },
        params: { type: "object" },
      },
    },
  },
  {
    type: "function",
    name: "close_plot",
    description: "Close the plot overlay when the student is done looking at it.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "sympy_check",
    description: "Exact symbolic check: equiv, simplify, solve, diff, or integrate via the SymPy sidecar.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        op: { type: "string", enum: ["equiv", "simplify", "solve", "diff", "integrate"] },
        left: { type: "string" },
        right: { type: "string" },
        expr: { type: "string" },
        var: { type: "string" },
      },
      required: ["op"],
    },
  },
  {
    type: "function",
    name: "switch_page",
    description: "Switch the multi-page board. page is 1-based, or use action next/prev/new.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        page: { type: "number" },
        action: { type: "string", enum: ["next", "prev", "new"] },
      },
    },
  },
  {
    type: "function",
    name: "open_textbook",
    description: "Open the PDF viewer to a textbook page or the page matching a problem query.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        textbookId: { type: "string" },
        page: { type: "number" },
        query: { type: "string" },
      },
    },
  },
  {
    type: "function",
    name: "new_practice_problem",
    description: "Generate a practice problem matched to topic and difficulty.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        topic: { type: "string" },
        difficulty: { type: "string" },
      },
    },
  },
  {
    type: "function",
    name: "track_topic",
    description: "Record a topic attempt or mark it weak/strong so the tutor can revisit weak topics later.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        topic: { type: "string" },
        outcome: { type: "string", enum: ["attempt", "correct", "incorrect", "weak", "strong"] },
        note: { type: "string" },
      },
      required: ["topic"],
    },
  },
] as const;

export type ToolName = (typeof LIVE_TOOLS)[number]["name"];

export type ToolContext = {
  boardImageDataUrl?: string;
  transcript?: string;
  answer?: string;
  expected?: string;
  hintLevel?: number;
  attempts?: number;
  paused?: boolean;
};

function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export type ToolResult = Record<string, any>;

export async function executeTool(
  config: AppConfig,
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext = {},
  fetchImpl: typeof fetch = fetch,
): Promise<ToolResult> {
  if (name === "search_textbook") {
    const query = String(args.query ?? "");
    const books = await listTextbooks(config.dataDir);
    const hits = retrieveChunks(books, query, 4);
    return {
      ok: true,
      hits: hits.map((h) => ({
        textbook: h.textbookTitle,
        textbookId: h.textbookId,
        pageHint: h.pageHint,
        score: h.score,
        text: h.text,
      })),
      message: hits.length
        ? `Found ${hits.length} textbook excerpt(s).`
        : "No textbook excerpts matched. Ask the student to upload the PDF if needed.",
    };
  }

  if (name === "annotate_board") {
    return {
      ok: true,
      ui: { action: "annotate_board" },
      annotation: {
        kind: String(args.kind ?? "hint"),
        text: String(args.text ?? ""),
        placement: String(args.placement ?? "margin"),
      },
    };
  }

  if (name === "point_at" || name === "highlight_region") {
    return {
      ok: true,
      ui: {
        action: name,
        style: String(args.style ?? (name === "point_at" ? "circle" : "highlight")),
        x: args.x == null ? null : num(args.x, 80),
        y: args.y == null ? null : num(args.y, 80),
        w: num(args.w, 160),
        h: num(args.h, 36),
        lineIndex: args.lineIndex == null ? null : num(args.lineIndex, 0),
        strokeIndex: args.strokeIndex == null ? null : num(args.strokeIndex, 0),
        label: String(args.label ?? ""),
        color: "#d9480f",
        fadeMs: 45000,
      },
      spokenSummary: "Look at the marked line on the board.",
    };
  }

  if (name === "clear_highlights") {
    return { ok: true, ui: { action: "clear_highlights" } };
  }

  if (name === "pose_step") {
    const prompt = String(args.prompt ?? "Fill in the blank.");
    const expected = String(args.expected ?? "");
    const latex = String(args.latex ?? `${prompt} $\\square$`);
    const hints = Array.isArray(args.hints)
      ? args.hints.map(String)
      : ["Look at the previous line.", "Write the missing factor.", expected ? `The blank is ${expected}.` : "Try the boundary condition."];
    return {
      ok: true,
      ui: {
        action: "pose_step",
        step: {
          prompt,
          latex: latex.includes("square") ? latex : `${latex} \\;=\\; \\square`,
          expected,
          hints,
          hintLevel: 0,
          attempts: 0,
          solved: false,
        },
        lockFullSolution: true,
      },
      spokenSummary: "Fill in the blank on the board or in the answer box. I will wait.",
    };
  }

  if (name === "evaluate_answer") {
    const spoken = String(ctx.transcript ?? "")
      .split("\n")
      .reverse()
      .find((line) => line.startsWith("user:"))
      ?.replace(/^user:\s*/, "");
    const answer = String(args.answer ?? ctx.answer ?? spoken ?? "");
    const expected = String(args.expected ?? ctx.expected ?? "");
    if (!answer.trim()) {
      return { ok: false, error: "No answer yet.", ui: { action: "evaluate_answer", correct: false } };
    }
    let correct = normalizeAnswer(answer) === normalizeAnswer(expected);
    let method = "normalized";
    const sympy = await callSympy({ op: "equiv", left: normalizeAnswer(answer), right: normalizeAnswer(expected) });
    if (sympy.ok && typeof sympy.equal === "boolean") {
      correct = sympy.equal;
      method = "sympy";
    }
    return {
      ok: true,
      correct,
      method,
      sympyAvailable: sympy.available,
      ui: { action: "evaluate_answer", correct, answer, expected },
      spokenSummary: correct ? "That matches." : "That is not the blank yet. Try again or ask for a hint.",
      feedback: correct ? "Correct." : "Not yet. Look at the marked step.",
    };
  }

  if (name === "give_hint") {
    const attempts = ctx.attempts ?? 0;
    const paused = Boolean(ctx.paused);
    const force = Boolean(args.force);
    if (!force && attempts < 1 && !paused) {
      return {
        ok: false,
        error: "Hints unlock after a wrong attempt or a pause.",
        ui: { action: "give_hint", blocked: true },
      };
    }
    const level = Math.max(1, num(args.level, (ctx.hintLevel ?? 0) + 1));
    return {
      ok: true,
      ui: { action: "give_hint", level },
      spokenSummary: `Hint ${level} is on the board.`,
    };
  }

  if (name === "lock_full_solution") {
    const locked = Boolean(args.locked);
    return { ok: true, ui: { action: "lock_full_solution", locked } };
  }

  if (name === "demo_write") {
    return {
      ok: true,
      ui: {
        action: "demo_write",
        latex: String(args.latex ?? "E_n"),
        x: num(args.x, 48),
        y: num(args.y, 420),
      },
      spokenSummary: "Watch this short expression, then you write it.",
    };
  }

  if (name === "demo_erase") {
    return {
      ok: true,
      ui: { action: "demo_erase" },
      spokenSummary: "Your turn. Write the same expression.",
    };
  }

  if (name === "close_plot") {
    return { ok: true, ui: { action: "close_plot" }, spokenSummary: "Plot closed." };
  }

  if (name === "show_plot") {
    const preset = String(args.preset ?? "particle_in_box");
    return {
      ok: true,
      ui: {
        action: "show_plot",
        preset,
        expression: String(args.expression ?? "sin(n*pi*x/L)"),
        params: (args.params as Record<string, number>) ?? {},
      },
      spokenSummary: "I opened a plot. Move the sliders and tell me what changes.",
    };
  }

  if (name === "sympy_check") {
    const op = String(args.op ?? "equiv") as "equiv" | "simplify" | "solve" | "diff" | "integrate";
    const result = await callSympy({
      op,
      left: args.left ? String(args.left) : undefined,
      right: args.right ? String(args.right) : undefined,
      expr: args.expr ? String(args.expr) : undefined,
      var: args.var ? String(args.var) : "x",
    });
    return {
      ...result,
      ui: { action: "sympy_check" },
      spokenSummary: result.available
        ? result.ok
          ? "SymPy finished the check."
          : result.error
        : result.message,
    };
  }

  if (name === "switch_page") {
    return {
      ok: true,
      ui: {
        action: "switch_page",
        page: args.page == null ? null : num(args.page, 1),
        switchAction: args.action ? String(args.action) : null,
      },
    };
  }

  if (name === "open_textbook") {
    const books = await listTextbooks(config.dataDir);
    const query = String(args.query ?? "");
    const hits = query ? retrieveChunks(books, query, 1) : [];
    const book =
      books.find((b) => b.id === String(args.textbookId ?? "")) ??
      books.find((b) => b.id === hits[0]?.textbookId) ??
      books[0];
    if (!book) {
      return { ok: false, error: "No textbook uploaded yet.", ui: { action: "open_textbook" } };
    }
    const page = args.page == null ? hits[0]?.pageHint ?? 1 : num(args.page, 1);
    return {
      ok: true,
      ui: { action: "open_textbook", textbookId: book.id, title: book.title, page },
      excerpt: hits[0]?.text ?? "",
      spokenSummary: `Opening ${book.title} at page ${page}.`,
    };
  }

  if (name === "new_practice_problem") {
    const problem = await generatePracticeProblem(
      config,
      String(args.topic ?? "quantum mechanics"),
      String(args.difficulty ?? "intro"),
      fetchImpl,
    );
    return {
      ok: true,
      problem,
      ui: { action: "new_practice_problem", problem },
      spokenSummary: problem.prompt,
    };
  }

  if (name === "track_topic") {
    const state = await trackTopic(
      config.dataDir,
      String(args.topic ?? "general"),
      (String(args.outcome ?? "attempt") as "attempt" | "correct" | "incorrect" | "weak" | "strong"),
      args.note ? String(args.note) : undefined,
    );
    return { ok: true, progress: state, ui: { action: "track_topic", progress: state } };
  }

  if (name === "derive_step" || name === "check_work") {
    const problem = String(args.problem ?? ctx.transcript ?? "Continue the derivation on the board.");
    const textbookQuery = String(args.textbookQuery ?? problem);
    const books = await listTextbooks(config.dataDir);
    const hits = retrieveChunks(books, textbookQuery, 4);
    const textbookContext = hits.map((h) => `[${h.textbookTitle}] ${h.text}`).join("\n\n");

    let userWork = String(args.userWork ?? "");
    if (!userWork && ctx.boardImageDataUrl) {
      try {
        const pix = await mathpixToLatex(config, ctx.boardImageDataUrl, fetchImpl);
        if (pix?.latex) userWork = pix.latex;
      } catch {
        // Vision fallback: the reasoning model still sees the board image.
      }
    }

    const mode: DeriveRequest["mode"] =
      name === "check_work" ? "check" : args.mode === "full" ? "full" : "next_step";

    const result = await runDerivation(
      config,
      {
        problem,
        userWork,
        textbookContext,
        boardImageDataUrl: ctx.boardImageDataUrl,
        mode,
        spokenQuestion: ctx.transcript,
      },
      fetchImpl,
    );

    return {
      ok: true,
      mocked: result.mocked,
      firstWrongLine: result.firstWrongLine,
      lineIndex: result.firstWrongLine ? 3 : 0,
      strokeGroup: result.firstWrongLine ? "line-3" : "line-0",
      feedback: result.feedback,
      derivation: result.derivation,
      spokenSummary: result.derivation.spokenSummary,
      textbookHits: hits.length,
      ui: name === "check_work" && result.firstWrongLine
        ? { action: "point_at", style: "underline", lineIndex: 3, label: result.firstWrongLine, color: "#d9480f", fadeMs: 45000 }
        : { action: name },
    };
  }

  if ((UI_TOOLS as readonly string[]).includes(name)) {
    return { ok: false, error: `Unhandled tool: ${name}` };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}

export async function progressSnapshot(config: AppConfig) {
  return loadProgress(config.dataDir);
}
