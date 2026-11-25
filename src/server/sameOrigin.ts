import "server-only";
import { HttpError } from "./guards";

/**
 * CSRF guard for cookie-setting endpoints: a browser-sent Origin must match the host the browser
 * asked for. The Host header is used rather than `req.url`, which can carry the server's internal
 * listener address. Next.js derives the scheme of `req.url` from X-Forwarded-Proto, so that is not
 * trustworthy on its own: the scheme is compared only with TRUST_PROXY=1, using X-Forwarded-Proto
 * and X-Forwarded-Host from a proxy that sets them. Without it only host and port are compared.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const trusted = process.env.TRUST_PROXY === "1";
  const host = (trusted && req.headers.get("x-forwarded-host")) || req.headers.get("host");
  const proto = trusted ? req.headers.get("x-forwarded-proto") : null;
  let parsed: URL | null = null;
  try {
    parsed = new URL(origin);
  } catch {}
  const schemeOk = !proto || parsed?.protocol === `${proto}:`;
  if (!host || !parsed || parsed.host !== host || !schemeOk) {
    throw new HttpError(403, "Cross-origin request");
  }
}
