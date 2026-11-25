import "server-only";
import { HttpError } from "./guards";

/**
 * CSRF guard for cookie-setting endpoints: a browser-sent Origin must match the scheme and host
 * the browser asked for. The Host header is used rather than `req.url`, which can carry the
 * server's internal listener address; the scheme comes from the request URL. X-Forwarded-Host and
 * X-Forwarded-Proto are honoured only with TRUST_PROXY=1 (a proxy that sets them).
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const trusted = process.env.TRUST_PROXY === "1";
  const host = (trusted && req.headers.get("x-forwarded-host")) || req.headers.get("host");
  const proto =
    (trusted && req.headers.get("x-forwarded-proto")) || new URL(req.url).protocol.slice(0, -1);
  let parsed: URL | null = null;
  try {
    parsed = new URL(origin);
  } catch {}
  if (!host || !parsed || parsed.host !== host || parsed.protocol !== `${proto}:`) {
    throw new HttpError(403, "Cross-origin request");
  }
}
