import { describe, expect, it } from "vitest";
import {
  assertCanClose,
  assertCompanyChangeAllowed,
  assertDraft,
  assertInfoEditable,
  assertPublishable,
  mergeColumns,
  publishErrors,
  suggestAuditors,
  validateColumns,
  type ColumnInput,
  type ColumnSpec,
  type CycleStatus,
} from "@/server/cycleRules";
import { defaultColumns } from "@/server/defaultColumns";
import { HttpError } from "@/server/guards";
import { columnsSchema, createCycleSchema, updateCycleSchema } from "@/lib/schemas/cycles";

const system: ColumnSpec[] = defaultColumns.map((c) => ({ ...c, options: null }));

/** What the wizard sends for the untouched template. */
const templateInput = (): ColumnInput[] =>
  system.map((c) => ({
    key: c.key,
    label: c.label,
    dataType: c.dataType,
    isRequired: c.isRequired,
    isEnabled: c.isEnabled,
  }));

function statusOf(fn: () => void): number | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
}

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("freeze rules by cycle status", () => {
  const all: CycleStatus[] = ["draft", "open", "closed"];

  it("columns, delete and publish need a draft (409 otherwise)", () => {
    expect(all.map((s) => statusOf(() => assertDraft(s)))).toEqual([null, 409, 409]);
  });

  it("only an open cycle can be closed", () => {
    expect(all.map((s) => statusOf(() => assertCanClose(s)))).toEqual([409, null, 409]);
  });

  it("a draft accepts every info field", () => {
    expect(
      statusOf(() =>
        assertInfoEditable("draft", ["year", "title", "startDate", "dueDate", "topMin", "note"]),
      ),
    ).toBeNull();
  });

  it("an open cycle accepts only due date and note", () => {
    expect(statusOf(() => assertInfoEditable("open", ["dueDate", "note"]))).toBeNull();
    for (const f of ["year", "title", "startDate", "topMin"] as const) {
      expect(
        statusOf(() => assertInfoEditable("open", ["dueDate", f])),
        f,
      ).toBe(409);
    }
  });

  it("a closed cycle refuses every info change, even an empty one", () => {
    expect(statusOf(() => assertInfoEditable("closed", []))).toBe(409);
    expect(statusOf(() => assertInfoEditable("closed", ["note"]))).toBe(409);
  });

  it("the company set may change only while draft; auditors alone may change while open", () => {
    expect(statusOf(() => assertCompanyChangeAllowed("draft", ["a"], ["b", "c"]))).toBeNull();
    expect(statusOf(() => assertCompanyChangeAllowed("open", ["a", "b"], ["b", "a"]))).toBeNull();
    expect(statusOf(() => assertCompanyChangeAllowed("open", ["a", "b"], ["a"]))).toBe(409);
    expect(statusOf(() => assertCompanyChangeAllowed("open", ["a"], ["a", "b"]))).toBe(409);
    expect(statusOf(() => assertCompanyChangeAllowed("open", ["a"], ["b"]))).toBe(409);
    expect(statusOf(() => assertCompanyChangeAllowed("closed", ["a"], ["a"]))).toBe(409);
  });

  it("a frozen field names the field in Mongolian", () => {
    try {
      assertInfoEditable("open", ["title"]);
    } catch (e) {
      expect((e as HttpError).userMessage).toContain("Нэр");
    }
  });
});

describe("columns", () => {
  it("the untouched template is valid", () => {
    expect(validateColumns(mergeColumns(templateInput(), system), system)).toEqual([]);
  });

  it("system columns keep their label and type whatever the client sends", () => {
    const input = templateInput().map((c) =>
      c.key === "dept" ? { ...c, label: "Hacked", dataType: "number" } : c,
    );
    const dept = mergeColumns(input, system).find((c) => c.key === "dept")!;
    expect(dept.label).toBe("Газар, хэлтэс");
    expect(dept.dataType).toBe("text");
  });

  it("optional system columns can be toggled, required and reordered", () => {
    const input = templateInput()
      .map((c) => (c.key === "due_date" ? { ...c, isEnabled: true, isRequired: true } : c))
      .map((c) => (c.key === "description" ? { ...c, isEnabled: false } : c))
      .reverse();
    const merged = mergeColumns(input, system);
    expect(validateColumns(merged, system)).toEqual([]);
    expect(merged[0].key).toBe("is_top");
    expect(merged.find((c) => c.key === "due_date")).toMatchObject({
      isEnabled: true,
      isRequired: true,
    });
  });

  it("a locked column cannot be disabled or made optional", () => {
    for (const patch of [{ isEnabled: false }, { isRequired: false }]) {
      const input = templateInput().map((c) => (c.key === "risk" ? { ...c, ...patch } : c));
      const errors = validateColumns(mergeColumns(input, system), system);
      expect(errors.join()).toContain("түгжээтэй");
    }
    // is_top is locked as optional: it cannot be made required either
    const input = templateInput().map((c) => (c.key === "is_top" ? { ...c, isRequired: true } : c));
    expect(validateColumns(mergeColumns(input, system), system)).not.toEqual([]);
  });

  it("a system column cannot be deleted", () => {
    const input = templateInput().filter((c) => c.key !== "owner");
    expect(validateColumns(mergeColumns(input, system), system).join()).toContain("Хариуцагч");
  });

  it("computed and disabled columns cannot be required", () => {
    const a = templateInput().map((c) => (c.key === "level" ? { ...c, isRequired: true } : c));
    expect(validateColumns(mergeColumns(a, system), system).join()).toContain("тооцоолсон");
    const b = templateInput().map((c) =>
      c.key === "description" ? { ...c, isEnabled: false, isRequired: true } : c,
    );
    expect(validateColumns(mergeColumns(b, system), system).join()).toContain("идэвхгүй");
  });

  it("custom columns need a custom_ key, a custom type and a label", () => {
    const add = (c: Partial<ColumnInput>) =>
      validateColumns(
        mergeColumns(
          [
            ...templateInput(),
            {
              key: "custom_1",
              label: "Нэмэлт",
              dataType: "text",
              isRequired: false,
              isEnabled: true,
              ...c,
            },
          ],
          system,
        ),
        system,
      );
    expect(add({})).toEqual([]);
    expect(add({ key: "risk2" }).join()).toContain("custom_");
    expect(add({ key: "custom_Ab" }).join()).toContain("custom_");
    expect(add({ dataType: "computed" }).join()).toContain("төрөл");
    expect(add({ dataType: "ref" }).join()).toContain("төрөл");
    expect(add({ label: "   " }).join()).toContain("нэр");
  });

  it("keys must be unique", () => {
    const input = [
      ...templateInput(),
      { key: "custom_a", label: "A", dataType: "text", isRequired: false, isEnabled: true },
      { key: "custom_a", label: "B", dataType: "text", isRequired: false, isEnabled: true },
    ];
    expect(validateColumns(mergeColumns(input, system), system).join()).toContain("давхардсан");
  });

  it("a select column needs unique options", () => {
    const sel = (options: { code: string; label: string }[]) =>
      validateColumns(
        mergeColumns(
          [
            ...templateInput(),
            {
              key: "custom_s",
              label: "Сонголт",
              dataType: "select",
              isRequired: false,
              isEnabled: true,
              options,
            },
          ],
          system,
        ),
        system,
      );
    expect(sel([{ code: "o1", label: "Нэг" }])).toEqual([]);
    expect(sel([]).join()).toContain("сонголт оруулна");
    expect(
      sel([
        { code: "o1", label: "Нэг" },
        { code: "o1", label: "Хоёр" },
      ]).join(),
    ).toContain("давхардсан");
    expect(
      sel([
        { code: "o1", label: "Нэг" },
        { code: "o2", label: "Нэг" },
      ]).join(),
    ).toContain("давхардсан");
  });

  it("options of a non-select custom column are dropped", () => {
    const merged = mergeColumns(
      [
        ...templateInput(),
        {
          key: "custom_t",
          label: "T",
          dataType: "text",
          isRequired: false,
          isEnabled: true,
          options: [{ code: "x", label: "y" }],
        },
      ],
      system,
    );
    expect(merged.at(-1)!.options).toBeNull();
  });
});

describe("publish validation", () => {
  const ok = {
    status: "draft" as CycleStatus,
    startDate: day("2026-01-01"),
    dueDate: day("2026-02-01"),
    companyCount: 3,
    columns: system,
  };

  it("a complete draft is publishable", () => {
    expect(publishErrors(ok)).toEqual([]);
    expect(statusOf(() => assertPublishable(ok))).toBeNull();
  });

  it("the due date may equal the start date", () => {
    expect(publishErrors({ ...ok, dueDate: ok.startDate })).toEqual([]);
  });

  it("lists every problem at once", () => {
    const badSelect: ColumnSpec = {
      ...system[0],
      key: "custom_s",
      label: "Сонголт",
      section: "custom",
      dataType: "select",
      isSystem: false,
      isLocked: false,
      options: [],
    };
    const errors = publishErrors({
      ...ok,
      companyCount: 0,
      dueDate: day("2025-12-31"),
      columns: [...system, badSelect, { ...system[0] }],
    });
    expect(errors).toHaveLength(4);
    expect(errors.join("\n")).toMatch(/компани/);
    expect(errors.join("\n")).toMatch(/огноо/);
    expect(errors.join("\n")).toMatch(/сонголт/);
    expect(errors.join("\n")).toMatch(/давхардсан/);
  });

  it("a not-ready draft is a 400 with details; a non-draft is a 409", () => {
    try {
      assertPublishable({ ...ok, companyCount: 0 });
      throw new Error("expected a failure");
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).details).toHaveLength(1);
    }
    expect(statusOf(() => assertPublishable({ ...ok, status: "open" }))).toBe(409);
    expect(statusOf(() => assertPublishable({ ...ok, status: "closed" }))).toBe(409);
  });
});

describe("request schemas", () => {
  const body = {
    year: 2026,
    title: " RCSA 2026 ",
    startDate: "2026-01-01",
    dueDate: "2026-02-28",
    topMin: 5,
    note: "  ",
  };

  it("trims the title and stores an empty note as null", () => {
    expect(createCycleSchema.parse(body)).toMatchObject({ title: "RCSA 2026", note: null });
  });

  it("rejects impossible dates, unknown fields and out-of-range numbers", () => {
    expect(createCycleSchema.safeParse({ ...body, dueDate: "2026-02-30" }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, startDate: "2026-1-1" }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, status: "open" }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, year: 1999 }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, topMin: -1 }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, title: "" }).success).toBe(false);
    // year 0 round-trips in JavaScript but PostgreSQL DATE rejects it
    expect(createCycleSchema.safeParse({ ...body, startDate: "0000-01-01" }).success).toBe(false);
    expect(createCycleSchema.safeParse({ ...body, dueDate: "2101-01-01" }).success).toBe(false);
  });

  it("a patch may carry any subset of the fields", () => {
    expect(updateCycleSchema.parse({ note: "x", revision: "r" })).toEqual({
      note: "x",
      revision: "r",
    });
    expect(updateCycleSchema.safeParse({ note: "x" }).success).toBe(false); // revision required
    expect(updateCycleSchema.safeParse({ refVersionId: "x" }).success).toBe(false);
  });
});

describe("suggested auditors for a new cycle", () => {
  const companies = [
    { id: "c1", code: "khan_altai" },
    { id: "c2", code: "suu" },
    { id: "c3", code: "unknown" },
  ];
  const auditors = [
    { id: "a1", email: "auditor1@max.test" },
    { id: "a2", email: "auditor2@max.test" },
  ];
  const seed = { khan_altai: "auditor1@max.test", suu: "auditor1@max.test" };

  it("falls back to the seeded mapping, else none", () => {
    expect(suggestAuditors(companies, auditors, [], seed)).toEqual([
      { companyId: "c1", auditorId: "a1" },
      { companyId: "c2", auditorId: "a1" },
      { companyId: "c3", auditorId: null },
    ]);
  });

  it("prefers the newest earlier assignment and skips inactive auditors", () => {
    const recent = [
      { companyId: "c1", auditorId: "gone" }, // newest, but no longer an active auditor
      { companyId: "c1", auditorId: "a2" },
      { companyId: "c1", auditorId: "a1" }, // older
      { companyId: "c3", auditorId: "a2" },
    ];
    expect(suggestAuditors(companies, auditors, recent, seed)).toEqual([
      { companyId: "c1", auditorId: "a2" },
      { companyId: "c2", auditorId: "a1" },
      { companyId: "c3", auditorId: "a2" },
    ]);
  });

  it("ignores a seeded email that is not an active auditor", () => {
    expect(suggestAuditors(companies, [auditors[1]], [], seed)[0].auditorId).toBeNull();
  });
});

describe("request size bounds", () => {
  it("the largest column list the schema accepts fits the 2 MiB body cap", () => {
    // Mongolian script takes 3 bytes in UTF-8, the most any UTF-16 code unit can take.
    const wide = (n: number) => "ᠮ".repeat(n);
    const body = {
      revision: "r".repeat(64),
      columns: Array.from({ length: 60 }, (_, i) => ({
        key: `custom_${String(i).padStart(53, "x")}`,
        label: wide(200),
        dataType: "select",
        isRequired: false,
        isEnabled: true,
        options: Array.from({ length: 50 }, (_, j) => ({
          code: wide(18) + String(j).padStart(2, "0"),
          label: wide(100),
        })),
        help: wide(1000),
      })),
    };
    expect(columnsSchema.safeParse(body).success).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(2 * 1024 * 1024);
  });

  it("refuses control characters (they would inflate the JSON); notes keep line breaks", () => {
    const col = { key: "custom_a", dataType: "text", isRequired: false, isEnabled: true };
    const ok = (c: object) => columnsSchema.safeParse({ revision: "r", columns: [c] }).success;
    expect(ok({ ...col, label: "Нэр" })).toBe(true);
    expect(ok({ ...col, label: "a\u0001b" })).toBe(false);
    expect(ok({ ...col, label: "a\nb" })).toBe(false);
    expect(ok({ ...col, label: "Нэр", help: "мөр 1\nмөр 2" })).toBe(true);
  });
});
