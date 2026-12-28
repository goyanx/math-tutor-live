import cors from "cors";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { publicStatus, type AppConfig } from "./config.ts";
import { renderLatex, renderMixedMarkdown } from "./latex.ts";
import { createLiveSession, mintRealtimeClientSecret } from "./liveSession.ts";
import { ensureDataDirs, ingestPdf, listTextbooks, textbookPdfPath } from "./pdf.ts";
import { loadProgress } from "./progress.ts";
import { setPythonBin, sympyAvailable } from "./sympy.ts";
import { readFile } from "node:fs/promises";
import { retrieveChunks } from "./retrieval.ts";
import { PARTICLE_IN_BOX } from "./sampleDerivation.ts";
import { mintSessionToken, readBearer, verifySessionToken } from "./tokens.ts";
import { executeTool } from "./tools.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024 },
});

export type AppDeps = {
  config: AppConfig;
  fetchImpl?: typeof fetch;
};

function requireToken(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = readBearer(req.header("authorization")) || String(req.body?.token ?? "");
    const payload = token ? verifySessionToken(config.sessionSecret, token) : null;
    if (!payload) {
      res.status(401).json({ error: "Missing or expired session token. Call POST /api/token first." });
      return;
    }
    next();
  };
}

export async function createApp(deps: AppDeps): Promise<Express> {
  const { config } = deps;
  const fetchImpl = deps.fetchImpl ?? fetch;
  setPythonBin(config.pythonBin);
  await ensureDataDirs(config.dataDir);

  const app = express();
  app.disable("x-powered-by");
  app.use(cors());
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", async (_req, res) => {
    res.json({
      ok: true,
      ...publicStatus(config),
      sympy: await sympyAvailable(),
    });
  });

  app.post("/api/token", async (_req, res) => {
    if (!config.openaiApiKey) {
      res.status(503).json({
        error: "OPENAI_API_KEY is missing. Copy .env.example to .env, add your key, and restart.",
        code: "missing_openai_key",
        voiceReady: false,
      });
      return;
    }

    const minted = mintSessionToken(config.sessionSecret, config.voiceProvider, 600);
    const payload: Record<string, unknown> = {
      token: minted.token,
      expiresAt: minted.expiresAt,
      provider: config.voiceProvider,
      model: config.voiceProvider === "live" ? config.liveModel : config.realtimeModel,
      note:
        config.voiceProvider === "live"
          ? "GPT-Live uses the unified WebRTC interface: this short-lived token authorizes POST /api/session. The OpenAI API key stays on the server."
          : "Realtime fallback: also returning an OpenAI ephemeral client secret.",
    };

    if (config.voiceProvider === "realtime") {
      const secret = await mintRealtimeClientSecret({ config, fetchImpl });
      if (secret.status >= 400) {
        res.status(secret.status).json(secret.body);
        return;
      }
      payload.clientSecret = secret.body;
    }

    res.set("Cache-Control", "no-store");
    res.json(payload);
  });

  app.post("/api/session", requireToken(config), async (req, res) => {
    const sdp = typeof req.body?.sdp === "string" ? req.body.sdp : "";
    if (!sdp.trim()) {
      res.status(400).json({ error: "An SDP offer is required" });
      return;
    }
    if (sdp.length > 64_000) {
      res.status(413).json({ error: "SDP offer is too large" });
      return;
    }
    try {
      const result = await createLiveSession({ config, sdp, fetchImpl });
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Live session creation failed",
      });
    }
  });

  app.post("/api/tools/execute", async (req, res) => {
    const name = String(req.body?.name ?? "");
    const args = (req.body?.arguments ?? {}) as Record<string, unknown>;
    try {
      const result = await executeTool(
        config,
        name,
        args,
        {
          boardImageDataUrl: typeof req.body?.boardImageDataUrl === "string" ? req.body.boardImageDataUrl : undefined,
          transcript: typeof req.body?.transcript === "string" ? req.body.transcript : undefined,
        },
        fetchImpl,
      );
      res.json(result);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : "Tool failed",
      });
    }
  });

  app.post("/api/derive", async (req, res) => {
    try {
      const result = await executeTool(
        config,
        req.body?.mode === "check" ? "check_work" : "derive_step",
        {
          problem: String(req.body?.problem ?? "Help me with the work on the board."),
          mode: req.body?.mode === "full" ? "full" : "next_step",
          userWork: req.body?.userWork,
          textbookQuery: req.body?.textbookQuery,
        },
        {
          boardImageDataUrl: req.body?.boardImageDataUrl,
          transcript: req.body?.transcript,
        },
        fetchImpl,
      );
      res.json(result);
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : "Derive failed" });
    }
  });

  app.get("/api/demo/derivation", (_req, res) => {
    res.json({ derivation: PARTICLE_IN_BOX });
  });

  app.post("/api/latex/render", (req, res) => {
    const tex = String(req.body?.tex ?? "");
    const displayMode = req.body?.displayMode !== false;
    res.json(renderLatex(tex, displayMode));
  });

  app.post("/api/latex/mixed", (req, res) => {
    res.json({ html: renderMixedMarkdown(String(req.body?.text ?? "")) });
  });

  app.get("/api/textbooks", async (_req, res) => {
    const books = await listTextbooks(config.dataDir);
    res.json({
      textbooks: books.map((b) => ({
        id: b.id,
        title: b.title,
        filename: b.filename,
        uploadedAt: b.uploadedAt,
        pageCount: b.pageCount,
        chunks: b.chunks.length,
      })),
    });
  });

  app.post("/api/textbooks", upload.single("file"), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Upload a PDF in the file field." });
      return;
    }
    const name = req.file.originalname || "textbook.pdf";
    if (!name.toLowerCase().endsWith(".pdf") && req.file.mimetype !== "application/pdf") {
      res.status(400).json({ error: "Only PDF uploads are supported." });
      return;
    }
    try {
      const record = await ingestPdf({
        dataDir: config.dataDir,
        filename: name,
        buffer: req.file.buffer,
        title: typeof req.body?.title === "string" ? req.body.title : undefined,
      });
      res.status(201).json({
        id: record.id,
        title: record.title,
        pageCount: record.pageCount,
        chunks: record.chunks.length,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Could not read that PDF.",
      });
    }
  });

  app.get("/api/textbooks/:id/file", async (req, res) => {
    try {
      const buf = await readFile(textbookPdfPath(config.dataDir, String(req.params.id)));
      res.setHeader("Content-Type", "application/pdf");
      res.send(buf);
    } catch {
      res.status(404).json({ error: "Textbook PDF not found." });
    }
  });

  app.get("/api/progress", async (_req, res) => {
    res.json(await loadProgress(config.dataDir));
  });

  app.get("/api/textbooks/search", async (req, res) => {
    const q = String(req.query.q ?? "");
    const books = await listTextbooks(config.dataDir);
    res.json({ hits: retrieveChunks(books, q, 5) });
  });

  return app;
}
