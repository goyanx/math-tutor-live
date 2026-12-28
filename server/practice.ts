import type { AppConfig } from "./config.ts";

export type PracticeProblem = {
  topic: string;
  difficulty: string;
  prompt: string;
  expected: string;
  hint: string;
  source: "mock" | "openrouter";
};

const BANK: PracticeProblem[] = [
  {
    topic: "quantum mechanics",
    difficulty: "intro",
    prompt: "Infinite square well of width $L$. After imposing $\\psi(0)=0$, what condition does $\\psi(L)=0$ give for $k$?",
    expected: "k L = n pi",
    hint: "sin(kL) must vanish.",
    source: "mock",
  },
  {
    topic: "linear algebra",
    difficulty: "intro",
    prompt: "If $A = \\begin{pmatrix} 2 & 0 \\\\ 0 & 3 \\end{pmatrix}$, what are the eigenvalues?",
    expected: "2, 3",
    hint: "A diagonal matrix has eigenvalues on the diagonal.",
    source: "mock",
  },
  {
    topic: "calculus",
    difficulty: "intro",
    prompt: "Differentiate $x^2 \\sin x$.",
    expected: "2 x sin(x) + x**2 cos(x)",
    hint: "Use the product rule.",
    source: "mock",
  },
  {
    topic: "probability",
    difficulty: "intro",
    prompt: "A fair coin is tossed twice. What is $P(\\text{two heads})$?",
    expected: "1/4",
    hint: "The sample space has four equally likely outcomes.",
    source: "mock",
  },
];

export async function generatePracticeProblem(
  config: AppConfig,
  topic: string,
  difficulty: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PracticeProblem> {
  const wanted = (topic || "quantum mechanics").toLowerCase();
  const fallback =
    BANK.find((p) => p.topic.includes(wanted) || wanted.includes(p.topic)) ?? BANK[0];

  if (config.mockAi || !config.openrouterApiKey) {
    return { ...fallback, topic: topic || fallback.topic, difficulty: difficulty || fallback.difficulty };
  }

  const response = await fetchImpl(`${config.openrouterBaseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openrouterApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "math-tutor-live",
    },
    body: JSON.stringify({
      model: config.openrouterModel,
      temperature: 0.4,
      messages: [
        {
          role: "system",
          content:
            'Return JSON only: {"topic":string,"difficulty":string,"prompt":string,"expected":string,"hint":string}. Prompt may include $...$ math. expected should be a short checkable answer.',
        },
        {
          role: "user",
          content: `Create one practice problem. Topic: ${topic || "quantum mechanics"}. Difficulty: ${difficulty || "intro"}.`,
        },
      ],
    }),
  });
  if (!response.ok) return { ...fallback, source: "mock" };
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = data.choices?.[0]?.message?.content ?? "";
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    const parsed = JSON.parse(raw.slice(start, end + 1)) as PracticeProblem;
    return {
      topic: parsed.topic || topic,
      difficulty: parsed.difficulty || difficulty,
      prompt: parsed.prompt || fallback.prompt,
      expected: parsed.expected || fallback.expected,
      hint: parsed.hint || fallback.hint,
      source: "openrouter",
    };
  } catch {
    return { ...fallback, source: "mock" };
  }
}
