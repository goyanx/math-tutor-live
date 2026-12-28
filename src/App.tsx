import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addAnnotationToPage, Board } from "./canvas/Board";
import { latexToPlain, strokesForText } from "./canvas/demoInk";
import {
  emptyPage,
  groupStrokeLines,
  normalizePage,
  POINT_COLOR,
  seedDemoInk,
  snapshotCanvas,
  strokeBounds,
  uid,
} from "./canvas/engine";
import { PlotPanel } from "./components/PlotPanel";
import { renderLatexHtml, renderMixedHtml } from "./tutor/katex";
import { listSessions, saveSession } from "./tutor/sessions";
import type {
  Annotation,
  Derivation,
  FillInStep,
  Health,
  Page,
  PlotState,
  ProgressState,
  SavedSession,
  TextbookView,
  TranscriptLine,
} from "./types";
import { connectLive, executeLiveTool, parseFunctionCall, type LiveConnection } from "./voice/liveClient";

const DEMO = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");

const DEMO_TOOLS: Array<{ name: string; args: Record<string, unknown> }> = [
  { name: "point_at", args: { lineIndex: 2, style: "circle", label: "this line" } },
  { name: "highlight_region", args: { lineIndex: 3, style: "underline", label: "check here" } },
  {
    name: "pose_step",
    args: {
      prompt: "The wall at x = L forces which condition on k?",
      latex: "\\psi(L)=A\\sin(kL)=0 \\implies \\square",
      expected: "k L = n pi",
      hints: ["sin(theta)=0 when theta is an integer multiple of pi.", "kL = nπ", "kL = n pi"],
    },
  },
  { name: "show_plot", args: { preset: "particle_in_box", params: { n: 2, L: 1 } } },
  { name: "demo_write", args: { latex: "kL=n\\pi", x: 48, y: 430 } },
  { name: "demo_erase", args: {} },
  { name: "give_hint", args: { force: true } },
  { name: "evaluate_answer", args: { answer: "k L = n pi" } },
  { name: "lock_full_solution", args: { locked: false } },
  { name: "show_plot", args: { preset: "harmonic_oscillator" } },
  { name: "show_plot", args: { preset: "matrix_eigen" } },
  { name: "show_plot", args: { preset: "generic", expression: "sin(n*pi*x/L)" } },
  { name: "sympy_check", args: { op: "equiv", left: "x**2-1", right: "(x-1)*(x+1)" } },
  { name: "switch_page", args: { action: "new" } },
  { name: "new_practice_problem", args: { topic: "quantum mechanics", difficulty: "intro" } },
  { name: "track_topic", args: { topic: "infinite square well", outcome: "incorrect", note: "used n=0" } },
  { name: "open_textbook", args: { query: "square well", page: 1 } },
  { name: "clear_highlights", args: {} },
];

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [pages, setPages] = useState<Page[]>([emptyPage()]);
  const [pageIndex, setPageIndex] = useState(0);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [status, setStatus] = useState("Idle");
  const [liveOn, setLiveOn] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [derivations, setDerivations] = useState<Derivation[]>([]);
  const [problem, setProblem] = useState("Particle in a box: derive the energy levels.");
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [sessionId, setSessionId] = useState(() => uid("sess"));
  const [books, setBooks] = useState<Array<{ id: string; title: string; chunks: number }>>([]);
  const [fillIn, setFillIn] = useState<FillInStep | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [fullLocked, setFullLocked] = useState(true);
  const [plot, setPlot] = useState<PlotState | null>(null);
  const [textbookView, setTextbookView] = useState<TextbookView | null>(null);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [lastActivity, setLastActivity] = useState(Date.now());
  const boardRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveRef = useRef<LiveConnection | null>(null);
  const lastSnap = useRef<string>("");
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;
  const fillInRef = useRef(fillIn);
  fillInRef.current = fillIn;

  const page = normalizePage(pages[pageIndex] ?? pages[0]);

  const refreshMeta = useCallback(async () => {
    const [h, t, s, p] = await Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/textbooks").then((r) => r.json()),
      listSessions().catch(() => []),
      fetch("/api/progress").then((r) => r.json()).catch(() => null),
    ]);
    setHealth(h);
    setBooks(t.textbooks ?? []);
    setSessions(s);
    if (p) setProgress(p);
  }, []);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPages((prev) =>
        prev.map((pg) => ({
          ...normalizePage(pg),
          annotations: normalizePage(pg).annotations.filter((a) => !a.fadeAt || a.fadeAt > Date.now()),
        })),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const persist = useCallback(async () => {
    const saved: SavedSession = {
      id: sessionId,
      title: problem.slice(0, 48) || "Untitled session",
      updatedAt: new Date().toISOString(),
      pages: pagesRef.current.map(normalizePage),
      pageIndex: pageIndexRef.current,
      transcript: transcriptRef.current,
      derivations,
      fillIn,
      progress,
    };
    await saveSession(saved);
    setSessions(await listSessions());
  }, [sessionId, problem, derivations, fillIn, progress]);

  useEffect(() => {
    const t = setTimeout(() => {
      void persist();
    }, 800);
    return () => clearTimeout(t);
  }, [pages, transcript, derivations, fillIn, persist]);

  const appendTranscript = (role: TranscriptLine["role"], text: string) => {
    if (!text) return;
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && role !== "system") {
        return [...prev.slice(0, -1), { ...last, text: last.text + text }];
      }
      return [...prev, { id: uid("tr"), role, text }];
    });
  };

  const updatePage = (mut: (page: Page) => Page) => {
    setPages((prev) => {
      const next = prev.map(normalizePage);
      next[pageIndexRef.current] = mut(next[pageIndexRef.current]);
      return next;
    });
  };

  const resolveRegion = (ui: Record<string, unknown>) => {
    const current = normalizePage(pagesRef.current[pageIndexRef.current]);
    if (typeof ui.lineIndex === "number") {
      const line = groupStrokeLines(current)[ui.lineIndex];
      if (line) return { x: line.x - 8, y: line.y - 8, w: line.w + 16, h: line.h + 16 };
    }
    if (typeof ui.strokeIndex === "number" && current.strokes[ui.strokeIndex]) {
      const box = strokeBounds(current.strokes[ui.strokeIndex]);
      return { x: box.x - 8, y: box.y - 8, w: box.w + 16, h: box.h + 16 };
    }
    return {
      x: Number(ui.x ?? 60),
      y: Number(ui.y ?? 80),
      w: Number(ui.w ?? 160),
      h: Number(ui.h ?? 36),
    };
  };

  const applyUi = async (result: Record<string, unknown>) => {
    const ui = (result.ui ?? {}) as Record<string, unknown>;
    const action = String(ui.action ?? "");
    if (action === "point_at" || action === "highlight_region") {
      const region = resolveRegion(ui);
      const style = String(ui.style ?? (action === "point_at" ? "circle" : "highlight"));
      const kind = (["circle", "underline", "arrow", "highlight"].includes(style) ? style : "circle") as Annotation["kind"];
      const ann: Annotation = {
        id: uid("mark"),
        kind,
        text: String(ui.label ?? ""),
        x: region.x,
        y: region.y,
        w: region.w,
        h: region.h,
        x2: region.x + region.w,
        y2: region.y + region.h / 2,
        color: String(ui.color ?? POINT_COLOR),
        fadeAt: Number(ui.fadeMs ?? (DEMO ? 0 : 45000)) > 0 ? Date.now() + Number(ui.fadeMs ?? 45000) : undefined,
      };
      updatePage((pg) => ({ ...pg, annotations: [...pg.annotations, ann] }));
    }
    if (action === "clear_highlights") {
      updatePage((pg) => ({
        ...pg,
        annotations: pg.annotations.filter((a) => !["circle", "underline", "arrow", "highlight"].includes(a.kind)),
      }));
    }
    if (action === "pose_step" && ui.step) {
      setFillIn(ui.step as FillInStep);
      setFullLocked(true);
      setTypedAnswer("");
      updatePage((pg) => ({ ...pg, answerZone: { x: 340, y: 300, w: 240, h: 64 } }));
    }
    if (action === "evaluate_answer") {
      setFillIn((prev) =>
        prev
          ? {
              ...prev,
              attempts: prev.attempts + 1,
              solved: Boolean(ui.correct),
              lastAnswer: String(ui.answer ?? ""),
            }
          : prev,
      );
      if (ui.correct) {
        setFullLocked(false);
        setFillIn((prev) =>
          prev
            ? { ...prev, latex: prev.latex.replace(/\\square/g, String(ui.expected ?? prev.expected)) }
            : prev,
        );
      }
    }
    if (action === "give_hint" && !ui.blocked) {
      setFillIn((prev) => (prev ? { ...prev, hintLevel: Number(ui.level ?? prev.hintLevel + 1) } : prev));
    }
    if (action === "lock_full_solution") setFullLocked(Boolean(ui.locked));
    if (action === "demo_write") {
      const strokes = strokesForText(latexToPlain(String(ui.latex ?? "")), Number(ui.x ?? 48), Number(ui.y ?? 420));
      updatePage((pg) => ({ ...pg, demoStrokes: [] }));
      for (let i = 1; i <= strokes.length; i++) {
        await new Promise((r) => setTimeout(r, 80));
        const slice = strokes.slice(0, i);
        updatePage((pg) => ({ ...pg, demoStrokes: slice }));
      }
    }
    if (action === "demo_erase") {
      updatePage((pg) => ({ ...pg, demoStrokes: [] }));
    }
    if (action === "show_plot") {
      setPlot({
        preset: (ui.preset as PlotState["preset"]) || "particle_in_box",
        expression: String(ui.expression ?? "sin(n*pi*x/L)"),
        params: (ui.params as Record<string, number>) ?? {},
      });
    }
    if (action === "switch_page") {
      if (ui.switchAction === "new") {
        setPages((p) => [...p.map(normalizePage), emptyPage()]);
        setPageIndex(pagesRef.current.length);
      } else if (ui.switchAction === "next") {
        setPageIndex((i) => Math.min(pagesRef.current.length - 1, i + 1));
      } else if (ui.switchAction === "prev") {
        setPageIndex((i) => Math.max(0, i - 1));
      } else if (typeof ui.page === "number") {
        setPageIndex(Math.max(0, Math.min(pagesRef.current.length - 1, ui.page - 1)));
      }
    }
    if (action === "open_textbook" && ui.textbookId) {
      setTextbookView({
        textbookId: String(ui.textbookId),
        title: String(ui.title ?? "Textbook"),
        page: Number(ui.page ?? 1),
      });
    }
    if (action === "new_practice_problem" && ui.problem) {
      const p = ui.problem as { prompt: string };
      setProblem(p.prompt);
    }
    if (action === "track_topic" && ui.progress) setProgress(ui.progress as ProgressState);
    if (result.derivation) setDerivations((prev) => [...prev, result.derivation as Derivation]);
    if (action === "annotate_board" && result.annotation && boardRef.current) {
      const ann = result.annotation as { kind: Annotation["kind"]; text: string };
      updatePage((pg) => addAnnotationToPage(pg, boardRef.current!, ann.kind, ann.text));
    }
    if (typeof result.feedback === "string") appendTranscript("system", result.feedback);
    if (typeof result.spokenSummary === "string" && action !== "evaluate_answer") {
      appendTranscript("system", result.spokenSummary);
    }
    if (result.progress) setProgress(result.progress as ProgressState);
  };

  const runTool = async (name: string, args: Record<string, unknown>) => {
    const board = boardRef.current;
    const overlay = overlayRef.current;
    const snap = board && overlay ? snapshotCanvas(board, overlay) : lastSnap.current;
    const paused = Date.now() - lastActivity > 15000;
    return executeLiveTool(name, args, {
      boardImageDataUrl: snap,
      transcript: transcriptRef.current.map((l) => `${l.role}: ${l.text}`).join("\n"),
      answer: typedAnswer,
      expected: fillInRef.current?.expected,
      hintLevel: fillInRef.current?.hintLevel ?? 0,
      attempts: fillInRef.current?.attempts ?? 0,
      paused,
    });
  };

  const invokeTool = async (name: string, args: Record<string, unknown>) => {
    const result = await runTool(name, args);
    await applyUi(result);
    return result;
  };

  const handleLiveEvent = async (event: Record<string, unknown>) => {
    const type = String(event.type ?? "");
    if (type === "session.input_transcript.delta") {
      appendTranscript("user", String(event.delta ?? ""));
    } else if (type === "session.output_transcript.delta") {
      appendTranscript("assistant", String(event.delta ?? ""));
    } else if (type === "response.event") {
      const call = parseFunctionCall(event);
      if (call) {
        const result = await invokeTool(call.name, call.args);
        liveRef.current?.send({
          type: "response.item.create",
          event_id: crypto.randomUUID(),
          item: {
            type: "function_call_output",
            call_id: call.callId,
            output: JSON.stringify({
              spokenSummary: result.spokenSummary || result.feedback || result.message,
              firstWrongLine: result.firstWrongLine ?? null,
              lineIndex: result.lineIndex ?? null,
              correct: result.correct ?? null,
            }),
          },
        });
        liveRef.current?.send({ type: "response.create", event_id: crypto.randomUUID() });
      }
    } else if (type === "session.delegation.created") {
      const delegation = event.delegation as { id?: string; target?: string } | undefined;
      if (delegation?.target === "client" && delegation.id) {
        const result = await invokeTool("pose_step", {
          prompt: "What is the next condition?",
          latex: "\\square",
          expected: fillInRef.current?.expected || "k L = n pi",
        });
        liveRef.current?.send({
          type: "session.commentary.append",
          event_id: crypto.randomUUID(),
          delegation_id: delegation.id,
          content: String(result.spokenSummary || "Try the blank step on the board."),
        });
      }
    } else if (type === "error") {
      appendTranscript("system", String((event as { message?: string }).message ?? "Live error"));
    }
  };

  const startLive = async () => {
    if (!audioRef.current) return;
    try {
      const conn = await connectLive({
        audioEl: audioRef.current,
        handlers: {
          onStatus: setStatus,
          onReady: () => setLiveOn(true),
          onEvent: (ev) => {
            void handleLiveEvent(ev);
          },
        },
      });
      liveRef.current = conn;
      if (boardRef.current) await conn.attachBoard(boardRef.current);
    } catch (err) {
      setLiveOn(false);
      setStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const stopLive = async () => {
    await liveRef.current?.close();
    liveRef.current = null;
    setLiveOn(false);
  };

  const askTutor = async (mode: "next_step" | "full" | "check") => {
    if (mode === "full" && fullLocked) {
      appendTranscript("system", "Full solution is locked until you attempt the current step.");
      return;
    }
    setBusy(true);
    try {
      await invokeTool(mode === "check" ? "check_work" : "derive_step", {
        problem,
        mode,
        userWork: transcript.filter((l) => l.role === "user").map((l) => l.text).join(" "),
      });
    } catch (err) {
      appendTranscript("system", err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onPenUp = (snap: string) => {
    lastSnap.current = snap;
    setLastActivity(Date.now());
    if (liveRef.current) {
      liveRef.current.send({
        type: "session.thinking.append",
        event_id: crypto.randomUUID(),
        delegation_id: null,
        content: "The student finished a stroke on the board. Look at the latest board video before commenting.",
      });
    }
  };

  const uploadPdf = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/textbooks", { method: "POST", body: fd });
    const body = await res.json();
    if (!res.ok) {
      appendTranscript("system", body.error || "Upload failed");
      return;
    }
    appendTranscript("system", `Loaded textbook “${body.title}” (${body.chunks} chunks).`);
    await refreshMeta();
  };

  const resume = (s: SavedSession) => {
    setSessionId(s.id);
    setPages((s.pages?.length ? s.pages : [emptyPage()]).map(normalizePage));
    setPageIndex(s.pageIndex || 0);
    setTranscript(s.transcript || []);
    setDerivations(s.derivations || []);
    setFillIn(s.fillIn ?? null);
    setProgress(s.progress ?? progress);
    setProblem(s.title);
  };

  const runScriptedDemo = async () => {
    setPages([
      seedDemoInk({
        ...emptyPage(),
        annotations: [
          { id: "ann-demo", kind: "hint", text: "ψ(0)=ψ(L)=0", x: 360, y: 18 },
        ],
      }),
    ]);
    await invokeTool("point_at", { lineIndex: 2, style: "circle", label: "wave in the well" });
    await invokeTool("pose_step", DEMO_TOOLS[2].args);
    await invokeTool("show_plot", { preset: "particle_in_box", params: { n: 2, L: 1 } });
    setStatus("Demo: pointing + blank step + plot");
  };

  useEffect(() => {
    if (!DEMO) return;
    void (async () => {
      const data = await fetch("/api/demo/derivation").then((r) => r.json());
      setDerivations([data.derivation]);
      await runScriptedDemo();
      setTranscript([
        { id: "t1", role: "user", text: "Can you walk me through the infinite square well?" },
        { id: "t2", role: "assistant", text: "Look at the circled line, fill the blank, and watch the plot." },
      ]);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const missing = health?.missing ?? [];
  const latest = derivations[derivations.length - 1];
  const hintText = fillIn && fillIn.hintLevel > 0 ? fillIn.hints[Math.min(fillIn.hintLevel, fillIn.hints.length) - 1] : "";

  const banner = useMemo(() => {
    if (!health) return null;
    if (!missing.length && !health.mockAi) return null;
    return (
      <div className="banner">
        {missing.length ? `Missing ${missing.join(" and ")}. The board still works. ` : ""}
        {health.mockAi ? "Derivations use the built-in particle-in-a-box mock until OPENROUTER_API_KEY is set." : ""}
        {!health.openai ? " Live voice needs OPENAI_API_KEY." : ""}
        {health.sympy === false ? " SymPy sidecar is offline; algebra checks use a simpler fallback." : ""}
      </div>
    );
  }, [health, missing]);

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <strong>Math Tutor Live</strong>
          <span className="muted"> stylus board + GPT-Live</span>
        </div>
        <div className="top-actions">
          <button className={tool === "pen" ? "active" : ""} onClick={() => setTool("pen")}>Pen</button>
          <button className={tool === "eraser" ? "active" : ""} onClick={() => setTool("eraser")}>Eraser</button>
          <button onClick={() => { setPages((p) => [...p.map(normalizePage), emptyPage()]); setPageIndex(pages.length); }}>New page</button>
          <button disabled={pageIndex === 0} onClick={() => setPageIndex((i) => i - 1)}>Prev</button>
          <button disabled={pageIndex >= pages.length - 1} onClick={() => setPageIndex((i) => i + 1)}>Next</button>
          <span className="muted">Page {pageIndex + 1}/{pages.length}</span>
          <button onClick={() => void invokeTool("clear_highlights", {})}>Clear marks</button>
          {!liveOn ? (
            <button className="primary" onClick={() => void startLive()}>Start voice</button>
          ) : (
            <button className="danger" onClick={() => void stopLive()}>End voice</button>
          )}
        </div>
      </header>
      {banner}
      <div className="status muted">{status}</div>
      <main className="split">
        <section className="pane board-pane">
          <div className="board-stack">
            <Board
              page={page}
              tool={tool}
              color="#1b2430"
              width={2.6}
              onChange={(next) =>
                setPages((prev) => {
                  const copy = prev.map(normalizePage);
                  copy[pageIndex] = normalizePage(next);
                  return copy;
                })
              }
              onPenUp={onPenUp}
              boardRef={boardRef}
              overlayRef={overlayRef}
            />
            {plot && <PlotPanel plot={plot} onChange={setPlot} onClose={() => setPlot(null)} />}
          </div>
        </section>
        <section className="pane tutor-pane">
          <label className="field">
            Problem
            <input value={problem} onChange={(e) => setProblem(e.target.value)} />
          </label>
          <div className="row">
            <button disabled={busy} onClick={() => void askTutor("next_step")}>Next step</button>
            <button disabled={busy} onClick={() => void askTutor("check")}>Check my work</button>
            <button disabled={busy || fullLocked} onClick={() => void askTutor("full")}>
              {fullLocked ? "Full solution locked" : "Full solution"}
            </button>
          </div>
          {fillIn && (
            <div className="fill-in">
              <h2>Your turn</h2>
              <p>{fillIn.prompt}</p>
              <div className="katex-block" dangerouslySetInnerHTML={{ __html: renderLatexHtml(fillIn.latex, true) }} />
              <div className="row">
                <input
                  value={typedAnswer}
                  placeholder="Type the blank, or write in the answer zone"
                  onChange={(e) => {
                    setTypedAnswer(e.target.value);
                    setLastActivity(Date.now());
                  }}
                />
                <button onClick={() => void invokeTool("evaluate_answer", { answer: typedAnswer, expected: fillIn.expected })}>
                  Check answer
                </button>
                <button onClick={() => void invokeTool("give_hint", {})}>Hint</button>
              </div>
              {hintText && <p className="hint">Hint {fillIn.hintLevel}: {hintText}</p>}
              {fillIn.lastAnswer && <p className="muted">{fillIn.solved ? "Correct." : `Last try: ${fillIn.lastAnswer}`}</p>}
            </div>
          )}
          {textbookView && (
            <div className="pdf-pane">
              <div className="row">
                <strong>{textbookView.title} · p.{textbookView.page}</strong>
                <button onClick={() => setTextbookView(null)}>Close textbook</button>
              </div>
              <iframe title="textbook" src={`/api/textbooks/${textbookView.textbookId}/file#page=${textbookView.page}`} />
            </div>
          )}
          <div className="upload-row">
            <label className="file-btn">
              Upload textbook PDF
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadPdf(f);
                  e.target.value = "";
                }}
              />
            </label>
            <span className="muted">{books.length ? books.map((b) => b.title).join(", ") : "No textbooks yet"}</span>
          </div>
          <h2>Derivations</h2>
          <div className="derivations">
            {!latest && <p className="muted">Steps appear here as typeset LaTeX.</p>}
            {latest && (
              <article>
                <div className="muted">{latest.source}</div>
                <div dangerouslySetInnerHTML={{ __html: renderMixedHtml(latest.problem) }} />
                {latest.steps.map((step, i) => (
                  <div className="step" key={`${latest.id}-${i}`}>
                    <h3>{i + 1}. <span dangerouslySetInnerHTML={{ __html: renderMixedHtml(step.title) }} /></h3>
                    {step.latex && <div className="katex-block" dangerouslySetInnerHTML={{ __html: renderLatexHtml(step.latex, true) }} />}
                    {step.explanation && <p dangerouslySetInnerHTML={{ __html: renderMixedHtml(step.explanation) }} />}
                  </div>
                ))}
              </article>
            )}
          </div>
          <h2>Progress</h2>
          <div className="progress">
            {!progress?.topics.length && <p className="muted">Weak topics will show up here.</p>}
            {progress?.topics.map((t) => (
              <p key={t.topic} className={t.weak ? "weak" : ""}>
                {t.topic}: {t.correct}/{t.attempts} {t.weak ? "· revisit" : ""}
              </p>
            ))}
          </div>
          <h2>Dev tools</h2>
          <div className="dev-panel">
            <button onClick={() => void runScriptedDemo()}>Scripted demo</button>
            {DEMO_TOOLS.map((item) => (
              <button key={item.name + JSON.stringify(item.args)} onClick={() => void invokeTool(item.name, item.args)}>
                {item.name}
              </button>
            ))}
          </div>
          <h2>Transcript</h2>
          <div className="transcript">
            {transcript.map((line) => (
              <p key={line.id} className={`tr ${line.role}`}>
                <strong>{line.role}: </strong>
                {line.text}
              </p>
            ))}
          </div>
          <h2>Sessions</h2>
          <div className="sessions">
            {sessions.slice(0, 6).map((s) => (
              <button key={s.id} onClick={() => resume(s)}>
                {s.title} · {new Date(s.updatedAt).toLocaleString()}
              </button>
            ))}
          </div>
        </section>
      </main>
      <audio ref={audioRef} autoPlay />
    </div>
  );
}
