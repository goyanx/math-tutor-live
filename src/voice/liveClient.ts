export type LiveHandlers = {
  onStatus: (status: string) => void;
  onEvent: (event: Record<string, unknown>) => void;
  onReady: () => void;
};

export type LiveConnection = {
  close: () => Promise<void>;
  send: (event: Record<string, unknown>) => void;
  attachBoard: (canvas: HTMLCanvasElement) => Promise<void>;
  micStream: MediaStream;
  remoteStream: MediaStream | null;
};

export async function executeLiveTool(
  name: string,
  args: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const res = await fetch("/api/tools/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, arguments: args, ...extra }),
  });
  return res.json();
}

export function parseFunctionCall(event: Record<string, unknown>): { name: string; args: Record<string, unknown>; callId: string } | null {
  if (event.type !== "response.event") return null;
  const inner = event.event as Record<string, unknown> | undefined;
  if (inner?.type !== "response.output_item.done") return null;
  const item = inner.item as Record<string, unknown> | undefined;
  if (item?.type !== "function_call") return null;
  let args: Record<string, unknown> = {};
  try {
    args = JSON.parse(String(item.arguments ?? "{}"));
  } catch {
    args = {};
  }
  return { name: String(item.name ?? ""), args, callId: String(item.call_id ?? "") };
}

async function waitForIce(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      pc.removeEventListener("icegatheringstatechange", onState);
      reject(new Error("Timed out while gathering ICE candidates"));
    }, 10_000);
    function onState() {
      if (pc.iceGatheringState !== "complete") return;
      clearTimeout(timeout);
      pc.removeEventListener("icegatheringstatechange", onState);
      resolve();
    }
    pc.addEventListener("icegatheringstatechange", onState);
    onState();
  });
}

export async function connectLive(opts: {
  audioEl: HTMLAudioElement;
  handlers: LiveHandlers;
}): Promise<LiveConnection> {
  const { audioEl, handlers } = opts;
  handlers.onStatus("Minting session token…");
  const tokenRes = await fetch("/api/token", { method: "POST" });
  const tokenBody = await tokenRes.json();
  if (!tokenRes.ok) {
    throw new Error(tokenBody.error || "Could not mint a session token");
  }
  const token = tokenBody.token as string;

  handlers.onStatus("Requesting microphone…");
  const microphone = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: false,
  });

  const pc = new RTCPeerConnection();
  let remoteStream: MediaStream | null = null;
  pc.addEventListener("track", (event) => {
    remoteStream = new MediaStream([event.track]);
    audioEl.srcObject = remoteStream;
    audioEl.play().catch(() => {
      handlers.onStatus("Tap the page to allow audio playback.");
    });
  });
  for (const track of microphone.getAudioTracks()) pc.addTrack(track, microphone);

  const video = pc.addTransceiver("video", { direction: "sendonly" });
  const events = pc.createDataChannel("oai-events");
  let ready = false;
  let finalized = false;

  events.addEventListener("message", ({ data }) => {
    const event = JSON.parse(String(data)) as Record<string, unknown>;
    if (event.type === "session.started") {
      ready = true;
      handlers.onReady();
      handlers.onStatus("Live — talk and write");
    } else if (event.type === "session.closed") {
      finalized = true;
      handlers.onStatus("Conversation ended");
    }
    handlers.onEvent(event);
  });

  handlers.onStatus("Connecting to GPT-Live…");
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIce(pc);
  const sdp = pc.localDescription?.sdp;
  if (!sdp) throw new Error("Missing local SDP offer");

  const sessionRes = await fetch("/api/session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ sdp }),
  });
  const sessionBody = await sessionRes.json();
  if (!sessionRes.ok) {
    microphone.getTracks().forEach((t) => t.stop());
    pc.close();
    throw new Error(sessionBody.error?.message || sessionBody.error || "Live session failed");
  }
  await pc.setRemoteDescription({ type: "answer", sdp: sessionBody.transport.sdp });

  let boardTrack: MediaStreamTrack | null = null;

  return {
    micStream: microphone,
    get remoteStream() {
      return remoteStream;
    },
    send(event) {
      if (events.readyState === "open") events.send(JSON.stringify(event));
    },
    async attachBoard(canvas) {
      const stream = canvas.captureStream(8);
      const [track] = stream.getVideoTracks();
      boardTrack = track;
      await video.sender.replaceTrack(track);
      events.send(
        JSON.stringify({
          type: "session.thinking.append",
          event_id: crypto.randomUUID(),
          delegation_id: null,
          content: "The student is sharing the handwriting board as live video. Don't announce this change.",
        }),
      );
    },
    async close() {
      if (ready && events.readyState === "open") {
        events.send(JSON.stringify({ type: "session.close" }));
        await new Promise((r) => setTimeout(r, 400));
      }
      boardTrack?.stop();
      microphone.getTracks().forEach((t) => t.stop());
      events.close();
      pc.close();
      audioEl.srcObject = null;
      if (!finalized) handlers.onStatus("Disconnected");
    },
  };
}
