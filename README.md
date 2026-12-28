<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="Math Tutor Live — Voice + stylus math tutor powered by GPT-Live" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-d9a441?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-3d5a40?style=flat-square" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/KaTeX-derivations-1b2430?style=flat-square" alt="KaTeX" />
</p>

<p align="center">
  Write a derivation by hand. Talk it through. Let the tutor point, pose the next blank, and plot the wavefunction.
</p>

---

## Why this exists

Quantum mechanics and machine-learning math textbooks often print the answer and skip the derivation. Math Tutor Live is a local study desk for that gap: a full-screen stylus board, a small voice orb in the corner, and a tutor that can see the page.

It is built for relearning **linear algebra, calculus, probability, optimization, and quantum mechanics** by writing the steps yourself. The tutor is instructed to stay Socratic: point at your line, pose one blank, wait, hint only when you are stuck, and show a plot when a picture helps.

<p align="center">
  <img src="docs/assets/screenshot-voice-desktop.png" alt="Voice mode: full-screen board, pointing, blank card, plot, and corner orb" width="920" />
</p>

## Features

- **Voice mode by default.** The board fills the screen. One small corner orb starts and stops the tutor. Pen, eraser, and undo sit in a tiny pill. Setup lives behind a gear.
- **Stylus board.** Custom canvas with pen, eraser, pressure, palm rejection, and multiple pages. No tldraw license key.
- **Classic mode.** The earlier split pane, with derivations, transcript, and tool buttons, stays available from Settings.
- **GPT-Live voice.** `gpt-live-1.2` over WebRTC. The board is shared as canvas video so the model can see your writing. Full duplex: you can interrupt.
- **Hands-on tools.** The voice backend drives the app: pointing, blanks, hints, demo ink, plots, SymPy checks, page switches, textbook jumps, practice problems, and topic tracking.
- **Local textbooks.** Upload a PDF at runtime. Text is extracted, chunked, and retrieved so the tutor can match the book's problem and notation.
- **Works without keys.** Missing keys show a banner. Demo mode and the Dev tools panel exercise the UI with mocked particle-in-a-box output.

## Screenshots

| Tablet voice mode | Pointing + fill-in-the-blank |
| --- | --- |
| ![Voice mode at tablet size](docs/assets/screenshot-voice-tablet.png) | ![Orange circle on the handwritten wave and a KaTeX blank step](docs/assets/screenshot-pointing-blank.png) |

| 2×2 eigenvector visualizer | Dev tools (no API keys) |
| --- | --- |
| ![Editable 2×2 matrix with eigenvector arrows](docs/assets/screenshot-plot-eigen.png) | ![Dev tools buttons for each tutor tool](docs/assets/screenshot-dev-tools.png) |

<p align="center">
  <img src="docs/assets/demo-voice-mode.gif" alt="Voice-mode demo with the corner orb" width="800" />
</p>

## Architecture

```mermaid
flowchart LR
  tablet["Tablet or desktop browser<br/>stylus canvas + tutor pane"]
  live["GPT-Live WebRTC<br/>audio, board video, tool calls"]
  api["Local Node backend"]
  token["Short-lived session token<br/>OpenAI key stays on the server"]
  orouter["OpenRouter<br/>derive_step / check_work"]
  sympy["SymPy sidecar<br/>python/sympy_worker.py"]
  pdf["PDF retrieval<br/>gitignored data/"]
  sess["Sessions<br/>browser IndexedDB"]

  tablet -->|"SDP offer + canvas stream"| api
  api --> token
  api -->|"POST /v1/live/sessions"| live
  live -->|"function calls"| tablet
  tablet -->|"POST /api/tools/execute"| api
  api --> orouter
  api --> sympy
  api --> pdf
  tablet --> sess
```

GPT-Live uses the unified WebRTC interface: the browser never receives `OPENAI_API_KEY`. `POST /api/token` mints a 10-minute HMAC token; `POST /api/session` exchanges the SDP offer with OpenAI on the server.

## GPT-Live tools

These functions are declared in `server/tools.ts` and applied in the browser.

| Tool | What it does |
| --- | --- |
| `derive_step` | Next LaTeX steps, or a full solution only when unlocked and asked. |
| `check_work` | Finds the first wrong line and can point at it. |
| `search_textbook` | Retrieves uploaded textbook excerpts. |
| `annotate_board` | Places a short margin note, hint, or check-mark. |
| `point_at` / `highlight_region` | Circles, underlines, arrows, or highlights a region or handwritten line. |
| `clear_highlights` | Clears pointing marks. |
| `pose_step` | Shows a KaTeX step with a `\square` blank and marks an answer zone. |
| `evaluate_answer` | Checks the blank with SymPy when available. |
| `give_hint` | Graduated hints after a wrong attempt or a pause. |
| `lock_full_solution` | Locks or unlocks **Full solution**. |
| `demo_write` / `demo_erase` | Tutor writes a short expression in orange strokes, then erases it. |
| `show_plot` | Particle in a box, harmonic oscillator, 2×2 eigenvectors, or a generic expression. |
| `close_plot` | Closes the plot overlay. |
| `sympy_check` | Equivalence, simplify, solve, differentiate, integrate. |
| `switch_page` | Moves around the multi-page board. |
| `open_textbook` | Opens the PDF viewer at a page or matched problem. |
| `new_practice_problem` | Generates a problem for a topic and difficulty. |
| `track_topic` | Records weak topics for the Progress view. |

## Quick start

Requirements: Node.js 20+, Python 3 for SymPy, and a browser with a microphone.

```bash
git clone https://github.com/goyanx/math-tutor-live.git
cd math-tutor-live
cp .env.example .env
```

Edit `.env` and set at least:

```bash
OPENAI_API_KEY=...
OPENROUTER_API_KEY=...
```

Then:

```bash
npm install
pip install -r requirements.txt
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | GPT-Live voice. Never sent to the browser. |
| `OPENAI_LIVE_MODEL` | Default `gpt-live-1.2`. |
| `OPENAI_BACKEND_MODEL` | Responses model that calls tools. Default `gpt-6-luna`. |
| `OPENROUTER_API_KEY` | Reasoning model for rigorous LaTeX. |
| `OPENROUTER_MODEL` | Default `anthropic/claude-sonnet-4.5`. |
| `MATHPIX_APP_ID` / `MATHPIX_APP_KEY` | Optional handwriting-to-LaTeX. |
| `PYTHON_BIN` | Python for the SymPy sidecar. Default `python3`. |
| `HTTPS=1` | Self-signed HTTPS so a tablet can use the microphone on the LAN. |
| `VOICE_PROVIDER=realtime` | Optional fallback to the older Realtime API. |

On Windows PowerShell, set HTTPS with `$env:HTTPS="1"` before `npm run dev`.

## Demo mode without keys

No API keys are required to open the UI.

- [http://localhost:3000/?demo=1](http://localhost:3000/?demo=1) opens voice mode with a scripted tutor: pointing, a blank card, the plot overlay, and a simulated orb.
- Classic mode, behind the gear, still has the **Dev tools** panel for firing each tool by hand.
- Say things like “check my work”, “next step”, “new page”, or “show the full solution”. A blank can be answered by writing in the answer zone or saying the answer.
- Derivations fall back to the built-in walkthrough until `OPENROUTER_API_KEY` is set.
- If Python or SymPy is missing, `evaluate_answer` uses a normalized string check.

## Tablet tips

The server binds to `0.0.0.0` and prints LAN URLs such as `http://192.168.1.20:3000`.

Browsers allow the microphone only on **HTTPS** or **localhost**. For a tablet:

```bash
HTTPS=1 npm run dev
```

Open `https://<lan-ip>:3000` and accept the self-signed certificate. Keep the computer and tablet on the same Wi-Fi. Allow Node through the firewall on private networks. The layout stacks on narrower screens. Palm rejection prefers the pen and ignores touch while the pen is down.

## Project structure

```text
server/           Express API, GPT-Live session minting, tools, PDF retrieval
src/              React UI: canvas, tutor pane, plots, voice client
python/           SymPy stdin/stdout worker
tests/            Token, OpenRouter mock, PDF, KaTeX, tools, SymPy
docs/assets/      README banner, screenshots, demo GIF
data/             Runtime uploads and progress (gitignored except .gitkeep)
```

Useful scripts: `npm run dev`, `npm test`, `npm run build`, `npm start`.

## Privacy

- API keys stay in `.env` on the machine running the server.
- Textbook PDFs and extracted chunks stay in gitignored `data/uploads` and `data/textbooks`.
- Weak-topic progress is stored in gitignored `data/progress.json`.
- Voice mode, Classic mode, and the orb corner are remembered in `localStorage`.
- Study sessions (canvas, transcript, derivations) stay in the browser's IndexedDB.
- Live voice sends microphone audio and board video to OpenAI when you start a GPT-Live session.

## Roadmap

These are not implemented yet:

- Stronger handwriting recognition without Mathpix
- A public HTTPS deployment story beyond a home LAN
- Richer demo ink for unusual LaTeX

## License

[MIT](LICENSE). The handwriting surface is original canvas code, not tldraw. Orb adapted from goyanx/demerzel-chat.
