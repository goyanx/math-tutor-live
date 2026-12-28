import type { AppConfig } from "./config.ts";
import { mathpixToLatex } from "./mathpix.ts";
import { runDerivation, type DeriveRequest } from "./openrouter.ts";
import { listTextbooks } from "./pdf.ts";
import { retrieveChunks } from "./retrieval.ts";

export const LIVE_TOOLS = [
  {
    type: "function",
    name: "derive_step",
    description:
      "Produce rigorous LaTeX derivation steps for the tutor pane. Use for the next step or a full solution when the student asks.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        problem: { type: "string", description: "The problem or derivation request." },
        mode: { type: "string", enum: ["next_step", "full"] },
        userWork: { type: "string", description: "What the student has written so far, if known." },
        textbookQuery: { type: "string", description: "Search phrase to pull the textbook problem." },
      },
      required: ["problem"],
    },
  },
  {
    type: "function",
    name: "check_work",
    description:
      "Check the student's handwritten steps. Identify the first wrong line. Do not give the full solution unless asked.",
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
      properties: {
        query: { type: "string" },
      },
      required: ["query"],
    },
  },
  {
    type: "function",
    name: "annotate_board",
    description:
      "Place a short formula, hint, or check-mark annotation on the canvas without covering the student's work.",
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
] as const;

export type ToolName = (typeof LIVE_TOOLS)[number]["name"];

export type ToolContext = {
  boardImageDataUrl?: string;
  transcript?: string;
};

export async function executeTool(
  config: AppConfig,
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext = {},
  fetchImpl: typeof fetch = fetch,
) {
  if (name === "search_textbook") {
    const query = String(args.query ?? "");
    const books = await listTextbooks(config.dataDir);
    const hits = retrieveChunks(books, query, 4);
    return {
      ok: true,
      hits: hits.map((h) => ({
        textbook: h.textbookTitle,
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
      annotation: {
        kind: String(args.kind ?? "hint"),
        text: String(args.text ?? ""),
        placement: String(args.placement ?? "margin"),
      },
    };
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
      feedback: result.feedback,
      derivation: result.derivation,
      spokenSummary: result.derivation.spokenSummary,
      textbookHits: hits.length,
    };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}
