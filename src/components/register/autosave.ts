// Debounced autosave for register items. Each item has at most one save in flight; changes made
// meanwhile are merged and sent after it, so the server always gets them in order and each PATCH
// names the `updatedAt` returned by the previous one.
import type { ApiResult } from "@/lib/api-client";
import type { RegisterItem } from "@/server/cycleCompanies";
import type { ItemValues } from "@/server/registerRules";

export type ItemChange = Partial<ItemValues>;

/** b applied after a; custom values merge key by key. */
export function mergeChange(a: ItemChange, b: ItemChange): ItemChange {
  const merged: ItemChange = { ...a, ...b };
  if (a.customValues || b.customValues) {
    merged.customValues = { ...a.customValues, ...b.customValues };
  }
  return merged;
}

/** An item with a change applied locally (a null custom value removes the key). */
export function applyChange<T extends ItemValues>(item: T, change: ItemChange): T {
  const { customValues, ...plain } = change;
  const next = { ...item, ...plain };
  if (customValues) {
    const values = { ...item.customValues };
    for (const [k, v] of Object.entries(customValues)) {
      if (v === null) delete values[k];
      else values[k] = v;
    }
    next.customValues = values;
  }
  return next;
}

export interface AutosaveHooks {
  delayMs: number;
  save: (
    id: string,
    change: ItemChange,
    updatedAt: string,
  ) => Promise<ApiResult<{ item: RegisterItem }>>;
  /** A save succeeded: the server's item, plus changes made since that are still to be sent. */
  onSaved: (item: RegisterItem, unsent: ItemChange | undefined) => void;
  /** Someone else changed or deleted the item: saving stops until the screen is reloaded. */
  onStale: (message: string) => void;
  /** Any other failure: the change is kept and sent again with the next edit. */
  onError: (error: { message: string; details: string[] }) => void;
  onActiveChange: (active: number) => void;
}

export class ItemAutosave {
  private pending = new Map<string, ItemChange>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private inflight = new Map<string, Promise<void>>();
  private base = new Map<string, string>();
  private active = 0;
  stale = false;

  constructor(
    private hooks: AutosaveHooks,
    items: readonly RegisterItem[],
  ) {
    for (const i of items) this.base.set(i.id, i.updatedAt);
  }

  /** Whether any change is still waiting, being sent, or was kept after a failed save. */
  hasUnsaved(): boolean {
    return this.pending.size > 0 || this.inflight.size > 0;
  }

  track(item: RegisterItem) {
    this.base.set(item.id, item.updatedAt);
  }

  change(id: string, change: ItemChange) {
    this.pending.set(id, mergeChange(this.pending.get(id) ?? {}, change));
    clearTimeout(this.timers.get(id));
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        void this.flush(id);
      }, this.hooks.delayMs),
    );
  }

  /** Sends the item's unsent changes now (after any save already in flight). */
  flush(id: string): Promise<void> {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    const running = this.inflight.get(id);
    if (running) return running.then(() => this.flush(id));
    const change = this.pending.get(id);
    if (!change || this.stale) return Promise.resolve();
    this.pending.delete(id);
    const p = this.send(id, change).finally(() => this.inflight.delete(id));
    this.inflight.set(id, p);
    return p;
  }

  async flushAll(): Promise<void> {
    const ids = new Set([...this.pending.keys(), ...this.inflight.keys()]);
    await Promise.all([...ids].map((id) => this.flush(id)));
  }

  /** Drops an item's unsent changes and waits for its save in flight (before deleting it). */
  async forget(id: string): Promise<void> {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.pending.delete(id);
    await this.inflight.get(id);
    this.pending.delete(id);
    this.base.delete(id);
  }

  private setActive(delta: number) {
    this.active += delta;
    this.hooks.onActiveChange(this.active);
  }

  private async send(id: string, change: ItemChange): Promise<void> {
    this.setActive(1);
    try {
      const res = await this.hooks.save(id, change, this.base.get(id) ?? "");
      if (res.ok) {
        this.base.set(id, res.data.item.updatedAt);
        this.hooks.onSaved(res.data.item, this.pending.get(id));
      } else if (res.status === 409 || res.status === 404) {
        this.stale = true;
        this.hooks.onStale(res.message);
      } else {
        this.pending.set(id, mergeChange(change, this.pending.get(id) ?? {}));
        this.hooks.onError({ message: res.message, details: res.details });
      }
    } finally {
      this.setActive(-1);
    }
  }
}
