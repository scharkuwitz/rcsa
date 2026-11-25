import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { mn } from "@/lib/i18n/mn";
import { HttpError } from "./guards";
import { assertSameOrigin } from "./sameOrigin";

const MESSAGES = {
  400: mn.errors.invalidInput,
  413: mn.errors.invalidInput,
  401: mn.errors.unauthorized,
  403: mn.errors.forbidden,
  404: mn.errors.notFound,
  409: mn.errors.conflict,
};

const NO_STORE = "private, no-store";

/**
 * Wraps a route handler body: HttpError becomes its status, anything else a logged 500. Every
 * response is marked private and uncacheable, since it depends on the session cookie.
 */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    const res = await fn();
    res.headers.set("Cache-Control", NO_STORE);
    return res;
  } catch (e) {
    if (e instanceof HttpError) {
      return NextResponse.json(
        {
          error: e.message,
          message: e.userMessage ?? MESSAGES[e.status],
          ...(e.details?.length ? { details: e.details } : {}),
        },
        {
          status: e.status,
          headers: {
            "Cache-Control": NO_STORE,
            // The rest of an oversized upload is left unread, so do not reuse the connection.
            ...(e.status === 413 ? { Connection: "close" } : {}),
          },
        },
      );
    }
    // Next's own control-flow errors (prerender bail-outs, redirects) carry a digest: rethrow them.
    if (typeof e === "object" && e !== null && "digest" in e) throw e;
    console.error(e);
    return NextResponse.json(
      { error: "Internal error", message: mn.errors.server },
      { status: 500, headers: { "Cache-Control": NO_STORE } },
    );
  }
}

/**
 * CSRF guard for cookie-authenticated writes: only same-origin JSON requests are accepted. A
 * cross-site HTML form cannot send `application/json`, and a script on another origin is refused
 * by the Origin check.
 */
export function assertSameOriginJson(req: Request) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(400, "Content-Type must be application/json");
  }
  assertSameOrigin(req);
}

/** For a write without a body (publish, close, delete): same origin only. */
export function assertSameOriginWrite(req: Request) {
  assertSameOrigin(req);
}

/**
 * Reads a JSON body of at most `maxBytes`, counting bytes as they arrive, so a body without
 * Content-Length cannot be buffered whole. On overflow it just stops reading (no cancel), so the
 * 413 can still be sent on the socket. Returns null for a body that is not JSON.
 */
export async function readSmallJson(req: Request, maxBytes: number): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) {
    throw new HttpError(413, "Body too large");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) throw new HttpError(413, "Body too large");
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

/** Same-origin JSON body, size-capped and validated; a schema failure is a 400 with details. */
export async function readJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  maxBytes = 16 * 1024,
): Promise<z.infer<T>> {
  assertSameOriginJson(req);
  const parsed = schema.safeParse(await readSmallJson(req, maxBytes));
  if (!parsed.success) {
    const details = parsed.error.issues
      .slice(0, 20)
      .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
    throw new HttpError(400, "Invalid input", mn.errors.invalidInput, details);
  }
  return parsed.data;
}

/** Ids are cuids; anything else (NUL, huge strings) can never match and must not reach SQL. */
export function parseId(id: string): string {
  if (!/^[\w-]{1,64}$/.test(id)) throw new HttpError(404, "Not found");
  return id;
}
