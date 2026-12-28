import { useEffect, useRef, type MutableRefObject, type PointerEvent } from "react";
import type { Annotation, Page, Stroke } from "../types";
import {
  canvasPoint,
  drawAnnotations,
  placeAnnotation,
  redrawBoard,
  snapshotCanvas,
  strokeWidth,
  uid,
} from "./engine";

type Props = {
  page: Page;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  onChange: (page: Page) => void;
  onPenUp: (snapshot: string) => void;
  boardRef: MutableRefObject<HTMLCanvasElement | null>;
  overlayRef: MutableRefObject<HTMLCanvasElement | null>;
};

export function Board({
  page,
  tool,
  color,
  width,
  onChange,
  onPenUp,
  boardRef,
  overlayRef,
}: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const penDownRef = useRef(false);
  const pageRef = useRef(page);
  pageRef.current = page;

  const resize = () => {
    const wrap = wrapRef.current;
    const board = boardRef.current;
    const overlay = overlayRef.current;
    if (!wrap || !board || !overlay) return;
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    for (const c of [board, overlay]) {
      c.width = Math.max(1, Math.floor(w * dpr));
      c.height = Math.max(1, Math.floor(h * dpr));
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    redrawBoard(board, pageRef.current, liveRef.current);
    drawAnnotations(overlay, pageRef.current.annotations, pageRef.current.answerZone);
  };

  useEffect(() => {
    resize();
    const wrap = wrapRef.current;
    const observer = wrap ? new ResizeObserver(() => resize()) : null;
    if (wrap && observer) observer.observe(wrap);
    const onResize = () => resize();
    window.addEventListener("resize", onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const board = boardRef.current;
    const overlay = overlayRef.current;
    if (!board || !overlay) return;
    redrawBoard(board, page, liveRef.current);
    drawAnnotations(overlay, page.annotations, page.answerZone);
  }, [page, boardRef, overlayRef]);

  const pointerDown = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (ev.pointerType === "touch" && penDownRef.current) return;
    if (ev.pointerType === "pen") penDownRef.current = true;
    const canvas = boardRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(ev.pointerId);
    drawingRef.current = true;
    const pt = canvasPoint(canvas, ev.nativeEvent);
    liveRef.current = {
      id: uid("stroke"),
      tool: ev.button === 5 || (ev.buttons & 32) !== 0 || tool === "eraser" ? "eraser" : "pen",
      color,
      width: strokeWidth(
        width,
        ev.pressure,
        ev.pointerType,
        ev.button === 5 || (ev.buttons & 32) !== 0 || tool === "eraser" ? "eraser" : "pen",
      ),
      points: [pt],
    };
    redrawBoard(canvas, pageRef.current, liveRef.current);
  };

  const pointerMove = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !liveRef.current) return;
    if (ev.pointerType === "touch" && penDownRef.current) return;
    const canvas = boardRef.current;
    if (!canvas) return;
    const events = ev.nativeEvent.getCoalescedEvents?.() ?? [ev.nativeEvent];
    for (const e of events) {
      liveRef.current.points.push(canvasPoint(canvas, e));
    }
    redrawBoard(canvas, pageRef.current, liveRef.current);
  };

  const endStroke = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (ev.pointerType === "pen") penDownRef.current = false;
    if (!drawingRef.current || !liveRef.current) return;
    drawingRef.current = false;
    const stroke = liveRef.current;
    liveRef.current = null;
    const next = { ...pageRef.current, strokes: [...pageRef.current.strokes, stroke] };
    onChange(next);
    const board = boardRef.current;
    const overlay = overlayRef.current;
    if (board && overlay) onPenUp(snapshotCanvas(board, overlay));
  };

  return (
    <div className="board-wrap" ref={wrapRef}>
      <canvas
        ref={boardRef}
        className="board-canvas"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      <canvas ref={overlayRef} className="board-overlay" />
    </div>
  );
}

export function addAnnotationToPage(
  page: Page,
  canvas: HTMLCanvasElement,
  kind: Annotation["kind"],
  text: string,
): Page {
  return {
    ...page,
    annotations: [...page.annotations, placeAnnotation(page, kind, text, canvas)],
  };
}
