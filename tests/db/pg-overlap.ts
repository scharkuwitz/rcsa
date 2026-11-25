// Records every query sent on a pg connection that is still busy with another one. Inside an
// interactive transaction Prisma uses a single connection, so this catches parallel queries there
// (pg 8 queues them with a deprecation warning, which Node prints once; pg 9 will fail instead).
import pg from "pg";

type Busy = { _activeQuery?: unknown; _queryQueue?: unknown[] };

export const overlaps: string[] = [];

const original = pg.Client.prototype.query;

export function watchOverlappingQueries() {
  pg.Client.prototype.query = function (this: pg.Client & Busy, ...args: unknown[]) {
    if (this._activeQuery || (this._queryQueue?.length ?? 0) > 0) {
      const q = args[0];
      const text = typeof q === "string" ? q : (q as { text?: string })?.text;
      overlaps.push(String(text).slice(0, 120));
    }
    return (original as (...a: unknown[]) => unknown).apply(this, args);
  } as typeof original;
}

export function unwatchOverlappingQueries() {
  pg.Client.prototype.query = original;
}
