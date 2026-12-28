import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { generate } from "selfsigned";
import { createServer as createViteServer } from "vite";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const prod = process.argv.includes("--prod") || process.env.NODE_ENV === "production";

function lanAddresses(): string[] {
  const nets = networkInterfaces();
  const out: string[] = [];
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === "IPv4" && !net.internal) out.push(net.address);
    }
  }
  return out;
}

async function tlsOptions() {
  const pems = await generate([{ name: "commonName", value: "math-tutor-live.local" }], {
    algorithm: "sha256",
    keySize: 2048,
    extensions: [
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          ...lanAddresses().map((ip) => ({ type: 7 as const, ip })),
        ],
      },
    ],
  });
  return { key: pems.private, cert: pems.cert };
}

async function main() {
  const config = loadConfig();
  const app = await createApp({ config });

  if (!prod) {
    const vite = await createViteServer({
      root,
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const dist = path.join(root, "dist");
    app.use(express.static(dist));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(dist, "index.html"));
    });
  }

  const proto = config.https ? "https" : "http";
  const server = config.https
    ? createHttpsServer(await tlsOptions(), app)
    : createHttpServer(app);

  server.listen(config.port, config.host, () => {
    const local = `${proto}://localhost:${config.port}`;
    console.log(`Math Tutor Live`);
    console.log(`  Local:   ${local}`);
    for (const ip of lanAddresses()) {
      console.log(`  LAN:     ${proto}://${ip}:${config.port}`);
    }
    if (!config.openaiApiKey) {
      console.log("  Voice:   OPENAI_API_KEY missing — UI runs, live talk is disabled.");
    } else {
      console.log(`  Voice:   ${config.voiceProvider} / ${config.voiceProvider === "live" ? config.liveModel : config.realtimeModel}`);
    }
    if (!config.openrouterApiKey) {
      console.log("  Derive:  OPENROUTER_API_KEY missing — mock particle-in-a-box steps.");
    } else {
      console.log(`  Derive:  OpenRouter ${config.openrouterModel}`);
    }
    if (!config.https) {
      console.log("  Tablet:  microphone needs HTTPS on non-localhost. Restart with HTTPS=1.");
    } else {
      console.log("  HTTPS:   self-signed cert. Accept the browser warning on the tablet.");
    }
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
