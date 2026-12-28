import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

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

function progressPath(dataDir: string) {
  return path.join(dataDir, "progress.json");
}

export async function loadProgress(dataDir: string): Promise<ProgressState> {
  try {
    const raw = await readFile(progressPath(dataDir), "utf8");
    return JSON.parse(raw) as ProgressState;
  } catch {
    return { topics: [], updatedAt: new Date().toISOString() };
  }
}

export async function trackTopic(
  dataDir: string,
  topic: string,
  outcome: "attempt" | "correct" | "incorrect" | "weak" | "strong",
  note?: string,
): Promise<ProgressState> {
  await mkdir(dataDir, { recursive: true });
  const state = await loadProgress(dataDir);
  const key = topic.trim() || "general";
  let row = state.topics.find((t) => t.topic.toLowerCase() === key.toLowerCase());
  if (!row) {
    row = { topic: key, attempts: 0, correct: 0, weak: false, lastSeen: "", notes: [] };
    state.topics.push(row);
  }
  row.lastSeen = new Date().toISOString();
  if (outcome === "attempt" || outcome === "incorrect" || outcome === "correct") row.attempts += 1;
  if (outcome === "correct" || outcome === "strong") row.correct += 1;
  if (outcome === "incorrect" || outcome === "weak") row.weak = true;
  if (outcome === "strong" || (row.attempts >= 3 && row.correct / row.attempts >= 0.7)) row.weak = false;
  if (note) row.notes = [...row.notes.slice(-4), note];
  state.updatedAt = row.lastSeen;
  await writeFile(progressPath(dataDir), JSON.stringify(state, null, 2));
  return state;
}
