export type Point = { x: number; y: number; p: number };

export type Stroke = {
  id: string;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  points: Point[];
};

export type Annotation = {
  id: string;
  kind: "formula" | "hint" | "check" | "cross";
  text: string;
  x: number;
  y: number;
};

export type Page = {
  id: string;
  strokes: Stroke[];
  annotations: Annotation[];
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

export type SavedSession = {
  id: string;
  title: string;
  updatedAt: string;
  pages: Page[];
  pageIndex: number;
  transcript: TranscriptLine[];
  derivations: Derivation[];
};

export type Health = {
  ok: boolean;
  openai: boolean;
  openrouter: boolean;
  mathpix: boolean;
  mockAi: boolean;
  liveModel: string;
  backendModel: string;
  voiceProvider: string;
  openrouterModel: string;
  voiceReady: boolean;
  derivationReady: boolean;
  missing: string[];
};
