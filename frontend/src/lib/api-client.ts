// Browser-side JSON calls to our own API. Errors come back as { message, details } in Mongolian.
import { mn } from "@/lib/i18n/mn";

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string; details: string[] };

export async function api<T = unknown>(
  url: string,
  init: { method: string; body?: unknown } = { method: "GET" },
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, status: res.status, data: data as T };
    return {
      ok: false,
      status: res.status,
      message: data?.message ?? mn.errors.server,
      details: Array.isArray(data?.details) ? data.details : [],
    };
  } catch {
    return { ok: false, status: 0, message: mn.errors.server, details: [] };
  }
}
