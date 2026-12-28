import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addAnnotationToPage, Board } from "./canvas/Board";
import { emptyPage, seedDemoInk, snapshotCanvas, uid } from "./canvas/engine";
import { renderLatexHtml, renderMixedHtml } from "./tutor/katex";
import { listSessions, saveSession } from "./tutor/sessions";
import type {
  Derivation,
  Health,
  Page,
  SavedSession,
  TranscriptLine,
} from "./types";
import { connectLive, type LiveConnection } from "./voice/liveClient";

const DEMO = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");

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

  const page = pages[pageIndex] ?? pages[0];

  const refreshMeta = useCallback(async () => {
    const [h, t, s] = await Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/textbooks").then((r) => r.json()),
      listSessions().catch(() => []),
    ]);
    setHealth(h);
    setBooks(t.textbooks ?? []);
    setSessions(s);
  }, []);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (!DEMO) return;
    void (async () => {
      const data = await fetch("/api/demo/derivation").then((r) => r.json());
      setDerivations([data.derivation]);
      setPages((prev) => {
        const next = [...prev];
        next[0] = seedDemoInk({
          ...next[0],
          annotations: [
            { id: "ann-demo", kind: "hint", text: "ψ(0)=ψ(L)=0", x: 360, y: 18 },
            { id: "ann-check", kind: "check", text: "n starts at 1", x: 360, y: 54 },
          ],
        });
        return next;
      });
      setTranscript([
        { id: "t1", role: "user", text: "Can you walk me through the infinite square well?" },
        {
          id: "t2",
          role: "assistant",
          text: "Start from the Schrödinger equation and the wall boundary conditions. I'll put each step on the right.",
        },
      ]);
      setStatus("Demo: mocked QM derivation");
    })();
  }, []);

  const persist = useCallback(async () => {
    const saved: SavedSession = {
      id: sessionId,
      title: problem.slice(0, 48) || "Untitled session",
      updatedAt: new Date().toISOString(),
      pages: pagesRef.current,
      pageIndex: pageIndexRef.current,
      transcript: transcriptRef.current,
      derivations,
    };
    await saveSession(saved);
    setSessions(await listSessions());
  }, [sessionId, problem, derivations]);

  useEffect(() => {
    const t = setTimeout(() => {
      void persist();
    }, 800);
    return () => clearTimeout(t);
  }, [pages, transcript, derivations, persist]);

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

  const runTool = async (name: string, args: Record<string, unknown>) => {
    const board = boardRef.current;
    const overlay = overlayRef.current;
    const snap = board && overlay ? snapshotCanvas(board, overlay) : lastSnap.current;
    const res = await fetch("/api/tools/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        arguments: args,
        boardImageDataUrl: snap,
        transcript: transcriptRef.current.map((l) => `${l.role}: ${l.text}`).join("\n"),
      }),
    });
    return res.json();
  };

  const applyToolResult = (name: string, result: Record<string, unknown>) => {
    if (result.derivation) {
      setDerivations((prev) => [...prev, result.derivation as Derivation]);
    }
    if (name === "annotate_board" && result.annotation && boardRef.current) {
      const ann = result.annotation as { kind: "formula" | "hint" | "check" | "cross"; text: string };
      setPages((prev) => {
        const next = [...prev];
        next[pageIndexRef.current] = addAnnotationToPage(
          next[pageIndexRef.current],
          boardRef.current!,
          ann.kind,
          ann.text,
        );
        return next;
      });
    }
    if (typeof result.feedback === "string") {
      appendTranscript("system", result.feedback);
    }
  };

  const handleLiveEvent = async (event: Record<string, unknown>) => {
    const type = String(event.type ?? "");
    if (type === "session.input_transcript.delta") {
      appendTranscript("user", String(event.delta ?? ""));
    } else if (type === "session.output_transcript.delta") {
      appendTranscript("assistant", String(event.delta ?? ""));
    } else if (type === "response.event") {
      const inner = event.event as Record<string, unknown> | undefined;
      if (inner?.type === "response.output_item.done") {
        const item = inner.item as Record<string, unknown> | undefined;
        if (item?.type === "function_call") {
          const name = String(item.name ?? "");
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(String(item.arguments ?? "{}"));
          } catch {
            args = {};
          }
          const result = await runTool(name, args);
          applyToolResult(name, result);
          liveRef.current?.send({
            type: "response.item.create",
            event_id: crypto.randomUUID(),
            item: {
              type: "function_call_output",
              call_id: item.call_id,
              output: JSON.stringify({
                spokenSummary: result.spokenSummary || result.feedback || result.message,
                firstWrongLine: result.firstWrongLine ?? null,
                steps: result.derivation?.steps?.map((s: { title: string }) => s.title) ?? [],
              }),
            },
          });
          liveRef.current?.send({ type: "response.create", event_id: crypto.randomUUID() });
        }
      }
    } else if (type === "session.delegation.created") {
      const delegation = event.delegation as { id?: string; target?: string } | undefined;
      if (delegation?.target === "client" && delegation.id) {
        const result = await runTool("derive_step", {
          problem,
          mode: "next_step",
          userWork: transcriptRef.current.filter((l) => l.role === "user").map((l) => l.text).join(" "),
        });
        applyToolResult("derive_step", result);
        liveRef.current?.send({
          type: "session.commentary.append",
          event_id: crypto.randomUUID(),
          delegation_id: delegation.id,
          content: String(result.spokenSummary || result.feedback || "I wrote the next steps in the tutor pane."),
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
    setBusy(true);
    try {
      const board = boardRef.current;
      const overlay = overlayRef.current;
      const snap = board && overlay ? snapshotCanvas(board, overlay) : "";
      const res = await fetch("/api/derive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problem,
          mode,
          boardImageDataUrl: snap,
          userWork: transcript.filter((l) => l.role === "user").map((l) => l.text).join(" "),
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Derive failed");
      applyToolResult(mode === "check" ? "check_work" : "derive_step", result);
    } catch (err) {
      appendTranscript("system", err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onPenUp = (snap: string) => {
    lastSnap.current = snap;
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
    setPages(s.pages?.length ? s.pages : [emptyPage()]);
    setPageIndex(s.pageIndex || 0);
    setTranscript(s.transcript || []);
    setDerivations(s.derivations || []);
    setProblem(s.title);
  };

  const missing = health?.missing ?? [];
  const latest = derivations[derivations.length - 1];

  const banner = useMemo(() => {
    if (!health) return null;
    if (!missing.length && !health.mockAi) return null;
    return (
      <div className="banner">
        {missing.length
          ? `Missing ${missing.join(" and ")}. The board still works. `
          : ""}
        {health.mockAi
          ? "Derivations use the built-in particle-in-a-box mock until OPENROUTER_API_KEY is set."
          : ""}
        {!health.openai ? " Live voice needs OPENAI_API_KEY." : ""}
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
          <button className={tool === "pen" ? "active" : ""} onClick={() => setTool("pen")}>
            Pen
          </button>
          <button className={tool === "eraser" ? "active" : ""} onClick={() => setTool("eraser")}>
            Eraser
          </button>
          <button
            onClick={() => {
              setPages((p) => [...p, emptyPage()]);
              setPageIndex(pages.length);
            }}
          >
            New page
          </button>
          <button disabled={pageIndex === 0} onClick={() => setPageIndex((i) => i - 1)}>
            Prev
          </button>
          <button disabled={pageIndex >= pages.length - 1} onClick={() => setPageIndex((i) => i + 1)}>
            Next
          </button>
          <span className="muted">
            Page {pageIndex + 1}/{pages.length}
          </span>
          {!liveOn ? (
            <button className="primary" onClick={() => void startLive()}>
              Start voice
            </button>
          ) : (
            <button className="danger" onClick={() => void stopLive()}>
              End voice
            </button>
          )}
        </div>
      </header>
      {banner}
      <div className="status muted">{status}</div>
      <main className="split">
        <section className="pane board-pane">
          <Board
            page={page}
            tool={tool}
            color="#1b2430"
            width={2.6}
            onChange={(next) =>
              setPages((prev) => {
                const copy = [...prev];
                copy[pageIndex] = next;
                return copy;
              })
            }
            onPenUp={onPenUp}
            boardRef={boardRef}
            overlayRef={overlayRef}
          />
        </section>
        <section className="pane tutor-pane">
          <label className="field">
            Problem
            <input value={problem} onChange={(e) => setProblem(e.target.value)} />
          </label>
          <div className="row">
            <button disabled={busy} onClick={() => void askTutor("next_step")}>
              Next step
            </button>
            <button disabled={busy} onClick={() => void askTutor("check")}>
              Check my work
            </button>
            <button disabled={busy} onClick={() => void askTutor("full")}>
              Full solution
            </button>
          </div>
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
            <span className="muted">
              {books.length ? books.map((b) => b.title).join(", ") : "No textbooks yet"}
            </span>
          </div>
          <h2>Derivations</h2>
          <div className="derivations">
            {!latest && <p className="muted">Steps appear here as typeset LaTeX.</p>}
            {latest && (
              <article>
                <div className="muted">{latest.source}</div>
                <div dangerouslySetInnerHTML={{ __html: renderMixedHtml(latest.problem) }} />
                {latest.notation && (
                  <p className="muted" dangerouslySetInnerHTML={{ __html: renderMixedHtml(latest.notation) }} />
                )}
                {latest.steps.map((step, i) => (
                  <div className="step" key={`${latest.id}-${i}`}>
                    <h3>
                      {i + 1}.{" "}
                      <span dangerouslySetInnerHTML={{ __html: renderMixedHtml(step.title) }} />
                    </h3>
                    {step.latex && (
                      <div
                        className="katex-block"
                        dangerouslySetInnerHTML={{ __html: renderLatexHtml(step.latex, true) }}
                      />
                    )}
                    {step.explanation && (
                      <p dangerouslySetInnerHTML={{ __html: renderMixedHtml(step.explanation) }} />
                    )}
                  </div>
                ))}
              </article>
            )}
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
