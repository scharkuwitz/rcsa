// Request bodies for the cycle endpoints (zod). Shared by the route handlers and their tests.
import { z } from "zod";

export const id = z.string().regex(/^[\w-]{1,64}$/);

/** A calendar date as YYYY-MM-DD that really exists (no 2026-02-30), in the years 2000–2100. */
export const dateString = z
  .string()
  .regex(/^(20\d\d|2100)-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Invalid date");

// No control characters (they would also make the JSON bodies grow 6 bytes per character, which
// the size bounds below rely on not happening). Multi-line fields may keep tabs and line breaks.
export const oneLine = (s: string) => !/[\u0000-\u001f\u007f]/.test(s);
export const multiLine = (s: string) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s);

const info = {
  year: z.number().int().min(2000).max(2100),
  title: z.string().trim().min(1).max(200).refine(oneLine),
  startDate: dateString,
  dueDate: dateString,
  topMin: z.number().int().min(0).max(100),
  // An empty note is stored as null.
  note: z
    .string()
    .max(2000)
    .refine(multiLine)
    .nullable()
    .transform((s) => (s?.trim() ? s.trim() : null)),
};

export const createCycleSchema = z.strictObject(info);
const revision = z.string().max(64);

/** Changed fields only, plus the info revision they were edited from. */
export const updateCycleSchema = z
  .strictObject({ ...info, revision })
  .partial()
  .required({
    revision: true,
  });

/** Publish names the revision of the configuration the auditor confirmed. */
export const publishSchema = z.strictObject({ revision });

const option = z.strictObject({
  code: z.string().trim().min(1).max(20).refine(oneLine),
  label: z.string().trim().min(1).max(100).refine(oneLine),
});

// Size bounds: with at most 3 UTF-8 bytes per character, the largest list these allow stays under
// the columns route's 2 MiB body cap (tests/cycle-rules.test.ts builds it).

export const columnsSchema = z.strictObject({
  revision,
  columns: z
    .array(
      z.strictObject({
        key: z.string().max(60).refine(oneLine),
        label: z.string().max(200).refine(oneLine),
        dataType: z.string().max(20),
        isRequired: z.boolean(),
        isEnabled: z.boolean(),
        options: z.array(option).max(50).nullable().optional(),
        help: z.string().max(1000).refine(multiLine).nullable().optional(),
      }),
    )
    .min(1)
    .max(60),
});

export const companiesSchema = z.strictObject({
  revision,
  companies: z.array(z.strictObject({ companyId: id, auditorId: id.nullable() })).max(1000),
});
