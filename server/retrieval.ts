export type TextbookChunk = {
  id: string;
  textbookId: string;
  title: string;
  pageHint: number | null;
  text: string;
};

export type TextbookRecord = {
  id: string;
  filename: string;
  title: string;
  uploadedAt: string;
  pageCount: number;
  chunks: TextbookChunk[];
};

const STOP = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "is", "are", "was",
  "be", "as", "by", "with", "that", "this", "from", "at", "it", "we", "you",
]);

export function chunkText(text: string, size = 900, overlap = 150): string[] {
  const cleaned = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
  if (!cleaned) return [];
  const chunks: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    let end = Math.min(cleaned.length, i + size);
    if (end < cleaned.length) {
      const slice = cleaned.slice(i, end);
      const breakAt = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "), slice.lastIndexOf("\n"));
      if (breakAt > size * 0.4) end = i + breakAt + 1;
    }
    const piece = cleaned.slice(i, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    i = Math.max(end - overlap, i + 1);
  }
  return chunks;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\\{}+\-*/^=.]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function scoreChunk(query: string, chunk: string): number {
  const q = tokenize(query);
  if (!q.length) return 0;
  const hay = chunk.toLowerCase();
  const tokens = tokenize(chunk);
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  let score = 0;
  for (const term of q) {
    if (hay.includes(term)) score += 2;
    score += tf.get(term) ?? 0;
  }
  // Prefer chunks that look like numbered problems.
  if (/\b(problem|exercise|example)\s+\d+/i.test(chunk) && /\d/.test(query)) score += 3;
  return score;
}

export function retrieveChunks(
  textbooks: TextbookRecord[],
  query: string,
  limit = 4,
): Array<TextbookChunk & { score: number; textbookTitle: string }> {
  const hits: Array<TextbookChunk & { score: number; textbookTitle: string }> = [];
  for (const book of textbooks) {
    for (const chunk of book.chunks) {
      const score = scoreChunk(query, `${chunk.title}\n${chunk.text}`);
      if (score > 0) hits.push({ ...chunk, score, textbookTitle: book.title });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}
