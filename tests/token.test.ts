import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app.ts";
import { mintSessionToken, verifySessionToken } from "../server/tokens.ts";
import { testConfig } from "./helpers.ts";

async function withServer(
  overrides: Parameters<typeof testConfig>[0],
  fn: (url: string) => Promise<void>,
  fetchImpl?: typeof fetch,
) {
  const config = await testConfig(overrides);
  const app = await createApp({ config, fetchImpl });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("no port");
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

describe("token endpoint", () => {
  it("returns 503 with a clear message when OPENAI_API_KEY is missing", async () => {
    await withServer({ openaiApiKey: "" }, async (url) => {
      const res = await fetch(`${url}/api/token`, { method: "POST" });
      const body = (await res.json()) as { code: string; error: string };
      expect(res.status).toBe(503);
      expect(body.code).toBe("missing_openai_key");
      expect(String(body.error)).toMatch(/OPENAI_API_KEY/);
    });
  });

  it("mints a short-lived session token without exposing the API key", async () => {
    await withServer({ openaiApiKey: "sk-test-not-real" }, async (url) => {
      const res = await fetch(`${url}/api/token`, { method: "POST" });
      const body = (await res.json()) as { token: string; provider: string; model: string };
      expect(res.status).toBe(200);
      expect(body.token).toBeTruthy();
      expect(JSON.stringify(body)).not.toContain("sk-test-not-real");
      expect(body.provider).toBe("live");
      expect(body.model).toBe("gpt-live-1.2");
      const payload = verifySessionToken("test-secret-please-ignore", body.token);
      expect(payload?.provider).toBe("live");
    });
  });

  it("rejects /api/session without a valid token", async () => {
    await withServer({ openaiApiKey: "sk-test-not-real" }, async (url) => {
      const res = await fetch(`${url}/api/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sdp: "v=0" }),
      });
      expect(res.status).toBe(401);
    });
  });

  it("forwards a Live SDP offer using the minted token", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      expect(String(input)).toBe("https://api.openai.com/v1/live/sessions");
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBe("Bearer sk-test-not-real");
      const body = JSON.parse(String(init?.body));
      expect(body.session.model).toBe("gpt-live-1.2");
      expect(body.transport.sdp).toContain("v=0");
      return new Response(JSON.stringify({ session: { id: "live_test" }, transport: { type: "webrtc", sdp: "answer" } }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    };

    await withServer(
      { openaiApiKey: "sk-test-not-real" },
      async (url) => {
        const tokenRes = await fetch(`${url}/api/token`, { method: "POST" });
        const { token } = (await tokenRes.json()) as { token: string };
        const res = await fetch(`${url}/api/session`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ sdp: "v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\n" }),
        });
        const body = (await res.json()) as { session: { id: string } };
        expect(res.status).toBe(201);
        expect(body.session.id).toBe("live_test");
      },
      fetchImpl,
    );
  });

  it("rejects expired tokens", () => {
    const minted = mintSessionToken("abc", "live", 10, Date.now() - 20_000);
    expect(verifySessionToken("abc", minted.token)).toBeNull();
  });
});
