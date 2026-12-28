import type { AppConfig } from "./config.ts";
import { PARTICLE_IN_BOX, mockCheckWork, type Derivation } from "./sampleDerivation.ts";

export type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
};

export type DeriveRequest = {
  problem: string;
  userWork?: string;
  textbookContext?: string;
  boardImageDataUrl?: string;
  mode: "next_step" | "full" | "check";
  spokenQuestion?: string;
};

export type DeriveResult = {
  derivation: Derivation;
  firstWrongLine: string | null;
  feedback: string;
  raw: string;
  mocked: boolean;
};

const SYSTEM = `You are a rigorous math and physics tutor helping a student relearn linear algebra, calculus, probability, optimization, and quantum mechanics.

Rules:
- Match the student's textbook notation when excerpts are provided.
- Teach step by step. Prefer the next 1-3 steps unless the student asked for a full solution.
- When checking work, identify the FIRST wrong line and explain why. Do not dump the full solution unless asked.
- Return JSON only, no markdown fences, with this shape:
{
  "problem": string,
  "notation": string,
  "firstWrongLine": string | null,
  "feedback": string,
  "spokenSummary": string,
  "steps": [{ "title": string, "latex": string, "explanation": string }]
}
- "latex" must be KaTeX-safe TeX without surrounding $...$ or $$...$$.
- "explanation" may include inline $...$ math.
- Keep spokenSummary short enough to say aloud.`;

export function parseDerivationJson(raw: string, fallbackProblem: string): {
  derivation: Derivation;
  firstWrongLine: string | null;
  feedback: string;
} {
  const trimmed = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Reasoning model did not return JSON");
  }
  const parsed = JSON.parse(trimmed.slice(start, end + 1)) as {
    problem?: string;
    notation?: string;
    firstWrongLine?: string | null;
    feedback?: string;
    spokenSummary?: string;
    steps?: Array<{ title?: string; latex?: string; explanation?: string }>;
  };
  const steps = (parsed.steps ?? [])
    .filter((s) => s && (s.latex || s.explanation || s.title))
    .map((s, i) => ({
      title: s.title?.trim() || `Step ${i + 1}`,
      latex: (s.latex ?? "").trim(),
      explanation: (s.explanation ?? "").trim(),
    }));
  if (!steps.length) throw new Error("Reasoning model returned no steps");
  return {
    firstWrongLine: parsed.firstWrongLine ?? null,
    feedback: parsed.feedback?.trim() || parsed.spokenSummary?.trim() || "Here are the next steps.",
    derivation: {
      id: `drv-${Date.now().toString(36)}`,
      problem: parsed.problem?.trim() || fallbackProblem,
      notation: parsed.notation?.trim() || "",
      steps,
      spokenSummary: parsed.spokenSummary?.trim() || "I wrote the next steps in the tutor pane.",
      source: "openrouter",
    },
  };
}

export async function runDerivation(
  config: AppConfig,
  req: DeriveRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<DeriveResult> {
  if (config.mockAi || !config.openrouterApiKey) {
    if (req.mode === "check") {
      const checked = mockCheckWork(req.userWork || req.problem);
      return {
        derivation: { ...checked.derivation, source: "mock" },
        firstWrongLine: checked.firstWrongLine,
        feedback: checked.feedback,
        raw: JSON.stringify(checked),
        mocked: true,
      };
    }
    const derivation = {
      ...PARTICLE_IN_BOX,
      source: "mock" as const,
      steps: req.mode === "full" ? PARTICLE_IN_BOX.steps : PARTICLE_IN_BOX.steps.slice(0, 3),
    };
    return {
      derivation,
      firstWrongLine: null,
      feedback: "OpenRouter is not configured, so this is a built-in particle-in-a-box walkthrough.",
      raw: JSON.stringify(derivation),
      mocked: true,
    };
  }

  const userParts: OpenRouterMessage["content"] = [];
  const text = [
    `Mode: ${req.mode}`,
    `Problem / request:\n${req.problem}`,
    req.spokenQuestion ? `Spoken question:\n${req.spokenQuestion}` : "",
    req.userWork ? `Student work (transcribed or described):\n${req.userWork}` : "",
    req.textbookContext ? `Textbook excerpts (match this notation):\n${req.textbookContext}` : "",
    req.mode === "full"
      ? "The student asked for a full solution. Still write numbered steps."
      : "Give only the next helpful steps unless checking work requires a correction.",
  ]
    .filter(Boolean)
    .join("\n\n");

  if (req.boardImageDataUrl) {
    userParts.push({ type: "text", text });
    userParts.push({ type: "image_url", image_url: { url: req.boardImageDataUrl } });
  }

  const body = {
    model: config.openrouterModel,
    temperature: 0.2,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: req.boardImageDataUrl ? userParts : text,
      },
    ],
  };

  const response = await fetchImpl(`${config.openrouterBaseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openrouterApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "math-tutor-live",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${errText.slice(0, 400)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content ?? "";
  const parsed = parseDerivationJson(raw, req.problem);
  return { ...parsed, raw, mocked: false };
}
