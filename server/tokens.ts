import { createHmac, timingSafeEqual } from "node:crypto";

export type SessionTokenPayload = {
  sub: string;
  iat: number;
  exp: number;
  provider: "live" | "realtime";
};

function b64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64url");
}

export function mintSessionToken(
  secret: string,
  provider: "live" | "realtime",
  ttlSeconds = 600,
  now = Date.now(),
): { token: string; expiresAt: number; payload: SessionTokenPayload } {
  const iat = Math.floor(now / 1000);
  const payload: SessionTokenPayload = {
    sub: "local-tutor",
    iat,
    exp: iat + ttlSeconds,
    provider,
  };
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(body).digest();
  return {
    token: `${body}.${b64url(sig)}`,
    expiresAt: payload.exp,
    payload,
  };
}

export function verifySessionToken(
  secret: string,
  token: string,
  now = Date.now(),
): SessionTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac("sha256", secret).update(body).digest();
  let given: Buffer;
  try {
    given = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionTokenPayload;
    if (!payload.exp || payload.exp * 1000 < now) return null;
    if (payload.provider !== "live" && payload.provider !== "realtime") return null;
    return payload;
  } catch {
    return null;
  }
}

export function readBearer(header: string | undefined): string | null {
  if (!header) return null;
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}
