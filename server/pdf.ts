import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { chunkText, type TextbookRecord } from "./retrieval.ts";

async function extractPdfText(buffer: Buffer): Promise<{ text: string; numpages: number }> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return { text: result.text || "", numpages: result.total || result.pages?.length || 0 };
  } finally {
    await parser.destroy();
  }
}

export function textbooksDir(dataDir: string): string {
  return path.join(dataDir, "textbooks");
}

export async function ensureDataDirs(dataDir: string): Promise<void> {
  await mkdir(path.join(dataDir, "textbooks"), { recursive: true });
  await mkdir(path.join(dataDir, "uploads"), { recursive: true });
  await mkdir(path.join(dataDir, "sessions"), { recursive: true });
}

export async function ingestPdf(opts: {
  dataDir: string;
  filename: string;
  buffer: Buffer;
  title?: string;
}): Promise<TextbookRecord> {
  await ensureDataDirs(opts.dataDir);
  const parsed = await extractPdfText(opts.buffer);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const title = (opts.title || opts.filename.replace(/\.pdf$/i, "")).trim() || "Untitled textbook";
  const pieces = chunkText(parsed.text || "");
  const record: TextbookRecord = {
    id,
    filename: opts.filename,
    title,
    uploadedAt: new Date().toISOString(),
    pageCount: parsed.numpages || 0,
    chunks: pieces.map((text, i) => ({
      id: `${id}-${i}`,
      textbookId: id,
      title,
      pageHint: parsed.numpages ? Math.min(parsed.numpages, Math.floor((i / Math.max(pieces.length, 1)) * parsed.numpages) + 1) : null,
      text,
    })),
  };
  await writeFile(path.join(opts.dataDir, "uploads", `${id}.pdf`), opts.buffer);
  await writeFile(path.join(textbooksDir(opts.dataDir), `${id}.json`), JSON.stringify(record, null, 2));
  return record;
}

export async function listTextbooks(dataDir: string): Promise<TextbookRecord[]> {
  await ensureDataDirs(dataDir);
  const dir = textbooksDir(dataDir);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  const books: TextbookRecord[] = [];
  for (const file of files) {
    const raw = await readFile(path.join(dir, file), "utf8");
    books.push(JSON.parse(raw) as TextbookRecord);
  }
  books.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
  return books;
}

export function textbookPdfPath(dataDir: string, id: string): string {
  return path.join(dataDir, "uploads", `${id}.pdf`);
}

export async function ingestPlainText(opts: {
  dataDir: string;
  filename: string;
  text: string;
  title?: string;
}): Promise<TextbookRecord> {
  await ensureDataDirs(opts.dataDir);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const title = (opts.title || opts.filename).trim();
  const pieces = chunkText(opts.text);
  const record: TextbookRecord = {
    id,
    filename: opts.filename,
    title,
    uploadedAt: new Date().toISOString(),
    pageCount: 1,
    chunks: pieces.map((text, i) => ({
      id: `${id}-${i}`,
      textbookId: id,
      title,
      pageHint: 1,
      text,
    })),
  };
  await writeFile(path.join(textbooksDir(opts.dataDir), `${id}.json`), JSON.stringify(record, null, 2));
  return record;
}
