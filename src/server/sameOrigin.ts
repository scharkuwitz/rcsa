import "server-only";
import { HttpError } from "./guards";

/**
 * CSRF guard for cookie-setting endpoints: a browser-sent Origin must be the app's own.
 *
 * - With PUBLIC_ORIGIN set (for example `https://rcsa.example.com`), the Origin must equal it
 *   exactly, scheme included. Set it in production.
 * - Otherwise the Origin host must equal the Host header (`req.url` can carry the server's internal
 *   listener address, and Next.js derives its scheme from X-Forwarded-Proto, so neither is used).
 *   With TRUST_PROXY=1, X-Forwarded-Host and X-Forwarded-Proto from the proxy are honoured too.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const publicOrigin = process.env.PUBLIC_ORIGIN?.replace(/\/+$/, "");
  if (publicOrigin) {
    if (origin !== publicOrigin) throw new HttpError(403, "Cross-origin request");
    return;
  }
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
