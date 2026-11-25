import "server-only";
import { HttpError } from "./guards";

/**
 * CSRF guard for cookie-setting endpoints: a browser-sent Origin must match the host the browser
 * asked for. The Host header is used rather than `req.url`, which can carry the server's internal
 * listener address. X-Forwarded-Host is honoured only with TRUST_PROXY=1 (a proxy that sets it).
 * Only host and port are compared, not the scheme.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const trusted = process.env.TRUST_PROXY === "1";
  const host = (trusted && req.headers.get("x-forwarded-host")) || req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {}
  if (!host || originHost !== host) throw new HttpError(403, "Cross-origin request");
}
