import "server-only";
import { HttpError } from "./guards";

/**
 * CSRF guard for cookie-setting endpoints: a browser-sent Origin must match the host the browser
 * asked for. The Host header (or X-Forwarded-Host from a reverse proxy) is used rather than
 * `req.url`, which can carry the server's internal listener address.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {}
  if (!host || originHost !== host) throw new HttpError(403, "Cross-origin request");
}
