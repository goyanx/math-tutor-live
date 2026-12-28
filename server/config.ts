import dotenv from "dotenv";
import { randomBytes } from "node:crypto";

dotenv.config();

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? fallback).trim();
}

function flag(name: string): boolean {
  const v = env(name).toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export type AppConfig = {
  openaiApiKey: string;
  liveModel: string;
  backendModel: string;
  realtimeModel: string;
  voiceProvider: "live" | "realtime";
  liveVoice: string;
  speechEagerness: "low" | "medium" | "high";
  openrouterApiKey: string;
  openrouterModel: string;
  openrouterBaseUrl: string;
  mathpixAppId: string;
  mathpixAppKey: string;
  port: number;
  host: string;
  https: boolean;
  sessionSecret: string;
  mockAi: boolean;
  dataDir: string;
  pythonBin: string;
};

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const eagerness = env("OPENAI_SPEECH_EAGERNESS", "low");
  const provider = env("VOICE_PROVIDER", "live") === "realtime" ? "realtime" : "live";
  const config: AppConfig = {
    openaiApiKey: env("OPENAI_API_KEY"),
    liveModel: env("OPENAI_LIVE_MODEL", "gpt-live-1.2"),
    backendModel: env("OPENAI_BACKEND_MODEL", "gpt-6-luna"),
    realtimeModel: env("OPENAI_REALTIME_MODEL", "gpt-realtime-2.1"),
    voiceProvider: provider,
    liveVoice: env("OPENAI_LIVE_VOICE", "marin"),
    speechEagerness: eagerness === "high" || eagerness === "medium" ? eagerness : "low",
    openrouterApiKey: env("OPENROUTER_API_KEY"),
    openrouterModel: env("OPENROUTER_MODEL", "anthropic/claude-sonnet-4.5"),
    openrouterBaseUrl: env("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
    mathpixAppId: env("MATHPIX_APP_ID"),
    mathpixAppKey: env("MATHPIX_APP_KEY"),
    port: Number(env("PORT", "3000")) || 3000,
    host: env("HOST", "0.0.0.0"),
    https: flag("HTTPS"),
    sessionSecret: env("SESSION_SECRET") || randomBytes(32).toString("hex"),
    mockAi: flag("MOCK_AI"),
    dataDir: env("DATA_DIR", "data"),
    pythonBin: env("PYTHON_BIN", "python3"),
  };
  return { ...config, ...overrides };
}

export function publicStatus(config: AppConfig) {
  const openai = Boolean(config.openaiApiKey);
  const openrouter = Boolean(config.openrouterApiKey);
  const mathpix = Boolean(config.mathpixAppId && config.mathpixAppKey);
  return {
    openai,
    openrouter,
    mathpix,
    mockAi: config.mockAi || !openrouter,
    liveModel: config.liveModel,
    backendModel: config.backendModel,
    realtimeModel: config.realtimeModel,
    voiceProvider: config.voiceProvider,
    openrouterModel: config.openrouterModel,
    voiceReady: openai && !config.mockAi,
    derivationReady: openrouter && !config.mockAi,
    missing: [
      !openai ? "OPENAI_API_KEY" : null,
      !openrouter ? "OPENROUTER_API_KEY" : null,
    ].filter(Boolean),
  };
}
