# Math Tutor Live

Voice + handwriting tutor for relearning linear algebra, calculus, probability, optimization, and quantum mechanics. Write on a stylus board, talk to GPT-Live, and read step-by-step derivations as typeset LaTeX in a split pane.

The canvas is a **custom MIT-licensed board** (Pointer Events, pressure, palm rejection). tldraw is not used: its SDK needs a license key for production, including personal production use.

## What you get

- Left: freehand stylus canvas (pen, eraser, pages). Palm rejection prefers the pen and ignores touch while the pen is down.
- Right: KaTeX derivations, live transcript, textbook upload, saved sessions.
- Voice: OpenAI **GPT-Live-1.2** (`gpt-live-1.2`) over WebRTC. The board is shared as canvas video so the model can see your writing.
- Hard steps: GPT-Live delegates `derive_step` / `check_work` / `search_textbook` / `annotate_board`. Derivations go through OpenRouter.
- Teaching style: next step by default, check handwritten work and name the first wrong line, full solution only when asked.
- Local sessions in the browser (IndexedDB). Textbook PDFs stay in gitignored `data/`.

## Requirements

- Node.js 20+ (22 recommended)
- A browser with a microphone. Chrome or Edge on Windows; Safari or Chrome on the tablet.
- Optional: OpenAI key for live voice, OpenRouter key for real derivations, Mathpix for handwriting-to-LaTeX.

No API keys are required to open the UI. Missing keys show a banner; derivations fall back to a built-in particle-in-a-box walkthrough.

## Setup on Windows

1. Install [Node.js LTS](https://nodejs.org/).
2. In this folder:

```bat
copy .env.example .env
notepad .env
npm install
npm run dev
```

3. Open [http://localhost:3000](http://localhost:3000).

Fill in `.env`:

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | GPT-Live voice. Never sent to the browser. |
| `OPENAI_LIVE_MODEL` | Default `gpt-live-1.2`. Use `gpt-live-1.1` if 1.2 is unavailable on your project. |
| `OPENAI_BACKEND_MODEL` | Responses model GPT-Live uses to call tools. Default `gpt-6-luna`. |
| `OPENROUTER_API_KEY` | Stronger reasoning model for rigorous LaTeX. |
| `OPENROUTER_MODEL` | Default `anthropic/claude-sonnet-4.5`. |
| `MATHPIX_APP_ID` / `MATHPIX_APP_KEY` | Optional handwriting OCR upgrade. |
| `HTTPS=1` | Self-signed HTTPS for tablet microphone access. |

`VOICE_PROVIDER=realtime` switches to the older Realtime API (`OPENAI_REALTIME_MODEL`, default `gpt-realtime-2.1`) and mints an OpenAI ephemeral client secret. GPT-Live is the default.

## GPT-Live and keys

GPT-Live-1.2 shipped on 18 Dec 2026 and is available on the OpenAI API (`POST /v1/live/sessions`) with audio, text, and live video.

The browser never sees `OPENAI_API_KEY`:

1. `POST /api/token` mints a short-lived HMAC session token (10 minutes).
2. The browser creates a WebRTC offer and `POST /api/session` with that token.
3. The server calls OpenAI with the real key and returns only the SDP answer.

That is the official GPT-Live unified interface. The older Realtime ephemeral-key flow is kept as a fallback.

## Tablet over LAN

The dev server binds to `0.0.0.0`. After `npm run dev`, the console prints LAN URLs such as `http://192.168.1.20:3000`.

Browsers only allow microphone access on **HTTPS** or **localhost**. A tablet opening `http://192.168.x.x:3000` will load the board, but voice will fail until you use HTTPS:

```bat
set HTTPS=1
npm run dev
```

On PowerShell:

```powershell
$env:HTTPS="1"
npm run dev
```

Then open `https://192.168.x.x:3000` on the tablet and accept the self-signed certificate warning. Keep the Windows PC and tablet on the same Wi-Fi. Allow Node through Windows Firewall for private networks if the tablet cannot connect.

USB tethering or a stylus-capable tablet browser both work; the layout stacks on narrower screens.

## Textbooks

Upload PDFs at runtime from the tutor pane. Nothing is committed.

Suggested sources (download yourself; do not put the files in git):

- Your QM textbook PDF
- *Mathematics for Machine Learning* from [mml-book.github.io](https://mml-book.github.io)

The server extracts text, chunks it, and retrieves excerpts so the tutor can match the book's problem and notation. Uploads live in `data/uploads` and `data/textbooks`.

## Using the tutor

1. Write the problem or your attempt on the board.
2. **Start voice** and talk, or use **Next step** / **Check my work** / **Full solution**.
3. GPT-Live can place a short hint or check-mark in the right margin so it does not cover your ink.
4. Sessions autosave. Resume from the list on the right.
5. Demo layout with mocked QM output: [http://localhost:3000/?demo=1](http://localhost:3000/?demo=1)

Interrupt the tutor by speaking over it; GPT-Live is full duplex.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API + Vite UI on port 3000 |
| `npm test` | Token, OpenRouter mock, PDF retrieval, LaTeX tests |
| `npm run build` | Production frontend build |
| `npm start` | Serve the production build |

## Tests

```bat
npm test
```

Covered:

- Token endpoint (missing key, mint, no key leak, Live session forwarding)
- OpenRouter `derive_step` with a mocked HTTP client
- PDF ingestion and retrieval
- KaTeX rendering

## Limitations

- Live GPT-Live calls need a real `OPENAI_API_KEY` with Live access. This repo was built and tested with mocks.
- GPT-Live may misread small handwriting. Zoom in, write larger, or enable Mathpix.
- The Responses backend model name (`OPENAI_BACKEND_MODEL`) must be one your OpenAI project can use.
- Self-signed HTTPS is enough for a home LAN; it is not a public deployment setup.
- Sessions are per browser profile, not synced across devices.
- Optional Realtime fallback does not stream the board as GPT-Live video.

## License

MIT. The handwriting surface is original canvas code, not tldraw.
