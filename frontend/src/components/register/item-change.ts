// Changes to a register item: a draft in the drawer is a partial set of fields, merged as the user
// edits and sent in one PATCH when they press «Хадгалах».
import type { ItemValues } from "@/lib/types";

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
