import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.resolve(__dirname, "../python/sympy_worker.py");

export type SympyRequest = {
  op: "ping" | "equiv" | "simplify" | "solve" | "diff" | "integrate";
  left?: string;
  right?: string;
  expr?: string;
  var?: string;
  order?: number;
};

export type SympyResult = {
  ok: boolean;
  available: boolean;
  equal?: boolean;
  result?: string;
  solutions?: string[];
  difference?: string;
  sympy?: string;
  error?: string;
  message?: string;
};

type Pending = {
  resolve: (value: SympyResult) => void;
  timer: ReturnType<typeof setTimeout>;
};

let child: ChildProcessWithoutNullStreams | null = null;
let buffer = "";
const queue: Pending[] = [];
let unavailableReason: string | null = null;

function pythonBin(): string {
  return process.env.PYTHON_BIN?.trim() || "python3";
}

export function setPythonBin(bin: string) {
  if (bin) process.env.PYTHON_BIN = bin;
}

function failAll(reason: string) {
  unavailableReason = reason;
  while (queue.length) {
    const pending = queue.shift()!;
    clearTimeout(pending.timer);
    pending.resolve({
      ok: false,
      available: false,
      error: reason,
      message: "SymPy is unavailable. Install Python and run pip install -r requirements.txt.",
    });
  }
}

function ensureWorker(): ChildProcessWithoutNullStreams | null {
  if (unavailableReason && !child) return null;
  if (child && !child.killed) return child;
  try {
    child = spawn(pythonBin(), [WORKER], { stdio: ["pipe", "pipe", "pipe"] });
  } catch (err) {
    unavailableReason = err instanceof Error ? err.message : String(err);
    return null;
  }
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      const pending = queue.shift();
      if (!pending) continue;
      clearTimeout(pending.timer);
      try {
        const parsed = JSON.parse(line) as SympyResult;
        pending.resolve({ ...parsed, available: true });
      } catch {
        pending.resolve({ ok: false, available: true, error: "Invalid SymPy worker response" });
      }
    }
  });
  child.stderr.setEncoding("utf8");
  child.on("error", (err) => {
    failAll(err.message);
    child = null;
  });
  child.on("exit", (code) => {
    if (queue.length) failAll(`SymPy worker exited (${code ?? "?"})`);
    child = null;
  });
  return child;
}

export function resetSympyWorker() {
  unavailableReason = null;
  if (child) {
    child.kill();
    child = null;
  }
  buffer = "";
}

export async function sympyAvailable(): Promise<boolean> {
  const result = await callSympy({ op: "ping" });
  return Boolean(result.ok && result.available);
}

export function callSympy(req: SympyRequest, timeoutMs = 8000): Promise<SympyResult> {
  if (unavailableReason) {
    return Promise.resolve({
      ok: false,
      available: false,
      error: unavailableReason,
      message: "SymPy is unavailable. Install Python and run pip install -r requirements.txt.",
    });
  }
  const proc = ensureWorker();
  if (!proc) {
    return Promise.resolve({
      ok: false,
      available: false,
      error: unavailableReason || "Could not start Python",
      message: "SymPy is unavailable. Install Python and run pip install -r requirements.txt.",
    });
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const idx = queue.findIndex((p) => p.timer === timer);
      if (idx >= 0) queue.splice(idx, 1);
      resolve({ ok: false, available: true, error: "SymPy timed out" });
    }, timeoutMs);
    queue.push({ resolve, timer });
    proc.stdin.write(JSON.stringify(req) + "\n");
  });
}

export function normalizeAnswer(text: string): string {
  return text
    .trim()
    .replace(/\$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\\,/g, "")
    .replace(/\s+/g, "")
    .replace(/\\pi/g, "pi")
    .replace(/\\hbar/g, "hbar")
    .replace(/\^/g, "**");
}
