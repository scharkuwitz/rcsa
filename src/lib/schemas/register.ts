// Request bodies for the register endpoints (zod). Custom values are only shape-checked here; the
// service checks them against the cycle's columns (registerRules.customValueErrors).
import { z } from "zod";
import { dateString, id, multiLine, oneLine } from "./cycles";

export const LONG_TEXT_MAX = 4000;

const short = z.string().max(200).refine(oneLine);
const long = z.string().max(LONG_TEXT_MAX).refine(multiLine);
const score = z.number().int().min(1).max(5).nullable();

/** Autosave: the changed fields only, plus the `updatedAt` the client last saw. */
export const itemPatchSchema = z
  .strictObject({
    updatedAt: z.string().max(40),
    dept: short,
    typeId: id.nullable(),
    risk: long,
    cause: long,
    description: long,
    currentControl: long,
    likelihood: score,
    impact: score,
    responseTypeId: id.nullable(),
    action: long,
    owner: short,
    dueDate: dateString.nullable(),
    isTop: z.boolean(),
    customValues: z
      .record(z.string().max(60), z.union([long, z.number(), z.boolean(), z.null()]))
      .refine((o) => Object.keys(o).length <= 60),
  })
  .partial()
  .required({ updatedAt: true });

/** Creating an item takes no fields: it starts empty and is filled by autosave. */
export const createItemSchema = z.strictObject({});

// The largest patch: 5 long fields and 60 custom values of 4000 characters at 3 UTF-8 bytes each,
// with JSON escapes for line breaks, stays under the 1 MiB body cap of the items route.
export const ITEM_BODY_MAX = 1024 * 1024;
