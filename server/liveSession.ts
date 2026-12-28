import type { AppConfig } from "./config.ts";
import { LIVE_TOOLS } from "./tools.ts";

export const LIVE_INSTRUCTIONS = `You are a patient math and quantum-mechanics tutor speaking with a student who writes by hand on a stylus board.

Conversation:
- Listen while they write. Do not rush. Speech eagerness is low so they can pause.
- Look at the live board video. Refer to what they actually wrote.
- Guide step by step. Ask them to try the next line. Give a full solution only if they ask.
- When checking work, name the first wrong line and why.

Delegation:
- Delegate when you need a rigorous derivation, a check of handwritten algebra, a textbook excerpt, or a board annotation.
- After the backend returns, explain the result in plain spoken language. Do not read long LaTeX aloud; mention the key equation and point them to the tutor pane.
- If the board is blank, ask what problem they want to work on.`;

export const BACKEND_INSTRUCTIONS = `You are the reasoning backend for a live math tutor.

Use tools:
- search_textbook when the student names a book problem or you need matching notation.
- derive_step for the next rigorous steps, or mode=full only if they asked for the full solution.
- check_work to inspect handwritten steps and find the first mistake.
- annotate_board to place a short hint, formula, or check-mark in the margin.

Return a short spoken summary plus the structured tool results. Never invent textbook page content.`;

export function buildLiveSessionConfig(config: AppConfig) {
  return {
    model: config.liveModel,
    instructions: LIVE_INSTRUCTIONS,
    speech_eagerness: config.speechEagerness,
    audio: {
      output: {
        voice: config.liveVoice,
      },
    },
    delegation: {
      type: "responses",
      responses: {
        model: config.backendModel,
        instructions: BACKEND_INSTRUCTIONS,
        tools: LIVE_TOOLS,
        tool_choice: "auto",
        parallel_tool_calls: false,
      },
    },
  };
}

export async function createLiveSession(opts: {
  config: AppConfig;
  sdp: string;
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: unknown }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (!opts.config.openaiApiKey) {
    return {
      status: 503,
      body: {
        error: "OPENAI_API_KEY is missing. Add it to .env and restart the server.",
        code: "missing_openai_key",
      },
    };
  }
  const response = await fetchImpl("https://api.openai.com/v1/live/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.config.openaiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session: buildLiveSessionConfig(opts.config),
      transport: { type: "webrtc", sdp: opts.sdp },
    }),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: text.slice(0, 500) };
  }
  return { status: response.status, body };
}

export async function mintRealtimeClientSecret(opts: {
  config: AppConfig;
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: unknown }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (!opts.config.openaiApiKey) {
    return {
      status: 503,
      body: {
        error: "OPENAI_API_KEY is missing. Add it to .env and restart the server.",
        code: "missing_openai_key",
      },
    };
  }
  const response = await fetchImpl("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.config.openaiApiKey}`,
      "Content-Type": "application/json",
      "OpenAI-Safety-Identifier": "math-tutor-live-local",
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model: opts.config.realtimeModel,
        audio: { output: { voice: opts.config.liveVoice } },
      },
    }),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: text.slice(0, 500) };
  }
  return { status: response.status, body };
}
