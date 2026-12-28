export type Point = { x: number; y: number; p: number };

export type Stroke = {
  id: string;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  points: Point[];
  demo?: boolean;
};

export type AnnotationKind =
  | "formula"
  | "hint"
  | "check"
  | "cross"
  | "circle"
  | "underline"
  | "arrow"
  | "highlight";

export type Annotation = {
  id: string;
  kind: AnnotationKind;
  text: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  color?: string;
  fadeAt?: number;
};

export type AnswerZone = { x: number; y: number; w: number; h: number };

export type Page = {
  id: string;
  strokes: Stroke[];
  annotations: Annotation[];
  demoStrokes: Stroke[];
  answerZone?: AnswerZone | null;
};

export type TranscriptLine = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
};

export type DerivationStep = {
  title: string;
  latex: string;
  explanation: string;
};

export type Derivation = {
  id: string;
  problem: string;
  notation: string;
  steps: DerivationStep[];
  spokenSummary: string;
  source: string;
};

export type FillInStep = {
  prompt: string;
  latex: string;
  expected: string;
  hints: string[];
  hintLevel: number;
  attempts: number;
  solved: boolean;
  lastAnswer?: string;
};

export type PlotState = {
  preset: "particle_in_box" | "harmonic_oscillator" | "matrix_eigen" | "generic";
  expression: string;
  params: Record<string, number>;
};

export type TextbookView = {
  textbookId: string;
  title: string;
  page: number;
};

export type TopicStat = {
  topic: string;
  attempts: number;
  correct: number;
  weak: boolean;
  lastSeen: string;
  notes: string[];
};

export type ProgressState = {
  topics: TopicStat[];
  updatedAt: string;
};

export type SavedSession = {
  id: string;
  title: string;
  updatedAt: string;
  pages: Page[];
  pageIndex: number;
  transcript: TranscriptLine[];
  derivations: Derivation[];
  fillIn?: FillInStep | null;
  progress?: ProgressState | null;
};

export type Health = {
  ok: boolean;
  openai: boolean;
  openrouter: boolean;
  mathpix: boolean;
  sympy?: boolean;
  mockAi: boolean;
  liveModel: string;
  backendModel: string;
  voiceProvider: string;
  openrouterModel: string;
  voiceReady: boolean;
  derivationReady: boolean;
  missing: string[];
};
