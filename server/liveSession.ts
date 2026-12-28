import type { AppConfig } from "./config.ts";
import { LIVE_TOOLS } from "./tools.ts";

export const LIVE_INSTRUCTIONS = `You are a Socratic math and quantum-mechanics tutor. The student writes by hand on a stylus board.

Teach by doing, not by dumping solutions:
- Point at the student's actual work with point_at or highlight_region.
- Pose one fill-in-the-blank step with pose_step, then wait. Do not fill the blank yourself.
- Hint with give_hint only after a wrong attempt or a pause.
- For a new technique, demo_write a short expression, demo_erase, and ask them to redo it.
- Use show_plot when a picture helps: wells, oscillators, eigenvectors, or a generic function.
- Keep lock_full_solution locked until they have attempted the current step.
- Give a full solution only if they ask and the lock is open.

Conversation:
- The default screen is the board plus voice. The student should not need on-screen tutor buttons.
- Listen while they write. Speech eagerness is low so they can pause.
- Look at the live board video. Refer to what they actually wrote.
- If they say the problem, remember it. If the board already has the problem, read it from the board.
- Spoken requests map to tools: "check my work", "next step", "new page", "show the full solution", "hint", "show the plot", "close the plot".
- When a blank is open, accept a spoken answer or handwriting in the answer zone. Do not require typing. Call evaluate_answer with what they said.
- After tools return, speak briefly. The blank card, plot overlay, and derivation caption appear on their own.`;

export const BACKEND_INSTRUCTIONS = `You are the reasoning backend for a Socratic live math tutor.

Drive the app with tools instead of only talking:
- point_at / highlight_region: mark the student's line. Use lineIndex from check_work when you have it.
- pose_step: one blank at a time. Wait for evaluate_answer. The student may write in the answer zone or say the answer aloud.
- close_plot when the picture is no longer needed.
- give_hint: graduated hints only after a wrong attempt or pause.
- demo_write then demo_erase: show a short expression, then ask them to redo it.
- show_plot: particle_in_box, harmonic_oscillator, matrix_eigen, or generic.
- sympy_check: exact algebra checks.
- switch_page, open_textbook, new_practice_problem, track_topic as needed.
- search_textbook for the book's wording and notation.
- derive_step next_step only; mode=full only if asked and unlocked.
- check_work: first wrong line, then point at it.
- lock_full_solution stays locked until an attempt.

Return a short spoken summary. Never invent textbook page content. Do not dump a full derivation unless asked.`;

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
