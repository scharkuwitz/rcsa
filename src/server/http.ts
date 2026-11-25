import "server-only";
import { NextResponse } from "next/server";
import { mn } from "@/lib/i18n/mn";
import { HttpError } from "./guards";

const MESSAGES = {
  400: mn.login.invalidInput,
  413: mn.login.invalidInput,
  401: mn.errors.unauthorized,
  403: mn.errors.forbidden,
  404: mn.errors.notFound,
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
        { error: e.message, message: MESSAGES[e.status] },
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
      { error: "Internal error" },
      { status: 500, headers: { "Cache-Control": NO_STORE } },
    );
  }
}
