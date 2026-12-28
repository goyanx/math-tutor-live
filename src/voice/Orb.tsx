import { useEffect, useRef, useState, type PointerEvent } from "react";
import { meterStream, type LevelMeter } from "./audioLevel";
import { ORB_SIZE, readOrbCorner, snapCorner, writeOrbCorner, type OrbCorner } from "./orbDock";
import { OrbSphere } from "./orbSphere";

export type OrbState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";

type Props = {
  state: OrbState;
  micStream?: MediaStream | null;
  remoteStream?: MediaStream | null;
  simulate?: boolean;
  onToggle: () => void;
  onCornerChange?: (corner: OrbCorner) => void;
};

export function Orb({ state, micStream, remoteStream, simulate, onToggle, onCornerChange }: Props) {
  const wrapRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sphereRef = useRef<OrbSphere | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [corner, setCorner] = useState<OrbCorner>(() =>
    typeof window === "undefined" ? "br" : readOrbCorner(window.localStorage),
  );
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const sphere = new OrbSphere(canvas, wrap);
    sphereRef.current = sphere;
    sphere.start();
    return () => {
      sphere.destroy();
      sphereRef.current = null;
    };
  }, []);

  useEffect(() => {
    let mic: LevelMeter | null = null;
    let remote: LevelMeter | null = null;
    if (micStream) mic = meterStream(micStream);
    if (remoteStream) remote = meterStream(remoteStream);
    let frame = 0;
    const tick = (t: number) => {
      let level = 0;
      if (simulate) {
        level = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(t / 180));
      } else if (state === "speaking" && remote) {
        level = remote.read();
      } else if ((state === "listening" || state === "thinking") && mic) {
        level = mic.read();
      }
      sphereRef.current?.setLevel(level);
      wrapRef.current?.style.setProperty("--audio-level", String(level));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      mic?.stop();
      remote?.stop();
    };
  }, [micStream, remoteStream, simulate, state]);

  const onPointerDown = (ev: PointerEvent<HTMLButtonElement>) => {
    drag.current = { x: ev.clientX, y: ev.clientY, moved: false };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const onPointerMove = (ev: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    if (Math.hypot(ev.clientX - drag.current.x, ev.clientY - drag.current.y) > 8) {
      drag.current.moved = true;
      setDragPos({ x: ev.clientX, y: ev.clientY });
    }
  };

  const onPointerUp = (ev: PointerEvent<HTMLButtonElement>) => {
    const start = drag.current;
    drag.current = null;
    setDragPos(null);
    if (!start) return;
    if (start.moved) {
      const next = snapCorner(ev.clientX, ev.clientY, window.innerWidth, window.innerHeight);
      setCorner(next);
      writeOrbCorner(window.localStorage, next);
      onCornerChange?.(next);
      return;
    }
    onToggle();
  };

  return (
    <button
      ref={wrapRef}
      type="button"
      className={`orb-widget corner-${corner} state-${state}${dragPos ? " dragging" : ""}`}
      style={
        dragPos
          ? { width: ORB_SIZE, height: ORB_SIZE, left: dragPos.x - ORB_SIZE / 2, top: dragPos.y - ORB_SIZE / 2, right: "auto", bottom: "auto" }
          : { width: ORB_SIZE, height: ORB_SIZE }
      }
      aria-label={state === "idle" || state === "error" ? "Start talking" : "Stop talking"}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <span className="circle-glow" />
      <span className="circle-ring" />
      <span className="circle-ring-outer" />
      <span className="circle-core">
        <canvas ref={canvasRef} className="orb-canvas" />
        <span className="circle-indicator">
          <svg className="ind ind-mic" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z" />
          </svg>
          <span className="ind ind-spinner" />
          <span className="ind ind-thinking"><i className="dot" /><i className="dot" /><i className="dot" /></span>
          <svg className="ind ind-error" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M11 7h2v7h-2zm0 9h2v2h-2z" />
          </svg>
        </span>
      </span>
    </button>
  );
}
