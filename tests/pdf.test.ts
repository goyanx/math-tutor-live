import { describe, expect, it } from "vitest";
import { ingestPdf, ingestPlainText, listTextbooks } from "../server/pdf.ts";
import { chunkText, retrieveChunks } from "../server/retrieval.ts";
import { minimalPdf, testConfig } from "./helpers.ts";

describe("PDF ingestion and retrieval", () => {
  it("chunks long textbook text with overlap", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} discusses the Hamiltonian and eigenfunctions.`).join("\n\n");
    const chunks = chunkText(text, 200, 40);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].length).toBeLessThanOrEqual(220);
  });

  it("extracts text from a PDF, stores chunks, and retrieves the matching problem", async () => {
    const config = await testConfig();
    const pdf = minimalPdf("Problem 2.5 infinite square well energy eigenvalues En particle in a box");
    const record = await ingestPdf({
      dataDir: config.dataDir,
      filename: "griffiths-sample.pdf",
      buffer: pdf,
      title: "Sample QM notes",
    });
    expect(record.chunks.length).toBeGreaterThan(0);
    expect(record.chunks[0].text.toLowerCase()).toContain("square well");

    const books = await listTextbooks(config.dataDir);
    const hits = retrieveChunks(books, "infinite square well energy", 3);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].textbookTitle).toBe("Sample QM notes");
    expect(hits[0].text).toMatch(/square well/i);
  });

  it("retrieves notation from ingested plain text when PDF fonts are unavailable", async () => {
    const config = await testConfig();
    await ingestPlainText({
      dataDir: config.dataDir,
      filename: "mml.txt",
      title: "Mathematics for Machine Learning",
      text: "Chapter 2 Linear Algebra. Problem 2.1 asks for the product of matrices A and B using the book's bold notation.",
    });
    const books = await listTextbooks(config.dataDir);
    const hits = retrieveChunks(books, "linear algebra matrices problem 2.1", 2);
    expect(hits[0].text).toContain("Problem 2.1");
  });
});
