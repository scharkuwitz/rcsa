import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemAutosave, applyChange, mergeChange } from "@/components/register/autosave";
import { ITEM_BODY_MAX, itemPatchSchema } from "@/lib/schemas/register";
import type { ApiResult } from "@/lib/api-client";
import type { RegisterItem } from "@/server/cycleCompanies";
import type { ColumnSpec, CycleStatus } from "@/server/cycleRules";
import { defaultColumns } from "@/server/defaultColumns";
import { HttpError, type AuthUser } from "@/server/guards";
import {
  COMPANY_STATUSES,
  assertCanRead,
  assertCanWrite,
  assertTransition,
  canTransition,
  customValueErrors,
  isOverdue,
  missingColumns,
  submitErrors,
  type ItemValues,
} from "@/server/registerRules";

const system: ColumnSpec[] = defaultColumns.map((c) => ({ ...c, options: null }));
const custom = (key: string, dataType: ColumnSpec["dataType"], extra: Partial<ColumnSpec> = {}) =>
  ({
    key,
    label: key,
    section: "custom",
    dataType,
    isRequired: false,
    isEnabled: true,
    isSystem: false,
    isLocked: false,
    options: null,
    help: null,
    ...extra,
  }) satisfies ColumnSpec;

const empty: ItemValues = {
  dept: "",
  typeId: null,
  risk: "",
  cause: "",
  description: "",
  currentControl: "",
  likelihood: null,
  impact: null,
  responseTypeId: null,
  action: "",
  owner: "",
  dueDate: null,
  isTop: false,
  customValues: {},
};
const complete: ItemValues = {
  ...empty,
  dept: "Санхүү",
  typeId: "t1",
  risk: "Эрсдэл",
  cause: "Шалтгаан",
  likelihood: 3,
  impact: 4,
  responseTypeId: "r1",
  action: "Арга хэмжээ",
  owner: "Хариуцагч",
};

const statusOf = (fn: () => void): number | null => {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
};

describe("company status transitions", () => {
  const allowed = new Set(["draft>open", "open>in_progress", "in_progress>sent"]);
  for (const from of COMPANY_STATUSES) {
    for (const to of [...COMPANY_STATUSES, "returned", "approved"]) {
      const ok = allowed.has(`${from}>${to}`);
      it(`${from} → ${to} is ${ok ? "allowed" : "refused"}`, () => {
        expect(canTransition(from, to)).toBe(ok);
        expect(statusOf(() => assertTransition(from, to))).toBe(ok ? null : 409);
      });
    }
  }
  it("refuses an unknown status", () => {
    expect(canTransition("bogus", "open")).toBe(false);
  });
});

describe("register permissions", () => {
  const auditor: AuthUser = {
    id: "a",
    email: "a@x",
    fullName: "A",
    role: "group_auditor",
    companyId: null,
  };
  const manager: AuthUser = {
    id: "m",
    email: "m@x",
    fullName: "M",
    role: "risk_manager",
    companyId: "c1",
  };
  const scope = (status: string, cycleStatus: CycleStatus = "open", companyId = "c1") => ({
    status,
    cycleStatus,
    companyId,
  });

  it("an auditor reads any register, drafts included, but never writes", () => {
    expect(statusOf(() => assertCanRead(auditor, scope("draft", "draft", "c9")))).toBeNull();
    expect(statusOf(() => assertCanRead(auditor, scope("in_progress")))).toBeNull();
    expect(statusOf(() => assertCanWrite(auditor, scope("in_progress")))).toBe(403);
  });
  it("a risk manager reads only their own company's published registers", () => {
    expect(statusOf(() => assertCanRead(manager, scope("open")))).toBeNull();
    expect(statusOf(() => assertCanRead(manager, scope("open", "open", "c2")))).toBe(403);
    expect(statusOf(() => assertCanRead(manager, scope("draft", "draft")))).toBe(404);
    expect(statusOf(() => assertCanRead({ ...manager, companyId: null }, scope("open")))).toBe(403);
  });
  it("a risk manager writes while open or in progress, and gets 409 after sent or close", () => {
    expect(statusOf(() => assertCanWrite(manager, scope("open")))).toBeNull();
    expect(statusOf(() => assertCanWrite(manager, scope("in_progress")))).toBeNull();
    expect(statusOf(() => assertCanWrite(manager, scope("sent")))).toBe(409);
    expect(statusOf(() => assertCanWrite(manager, scope("in_progress", "closed")))).toBe(409);
    expect(statusOf(() => assertCanWrite(manager, scope("open", "open", "c2")))).toBe(403);
  });
});

describe("overdue", () => {
  it("is past the due date and not sent", () => {
    expect(isOverdue("2026-01-01", "in_progress", "2026-01-02")).toBe(true);
    expect(isOverdue("2026-01-01", "open", "2026-01-01")).toBe(false);
    expect(isOverdue("2026-01-01", "sent", "2026-03-01")).toBe(false);
  });
});

describe("custom value validation", () => {
  const cols = [
    custom("custom_text", "text"),
    custom("custom_long", "longtext"),
    custom("custom_num", "number"),
    custom("custom_date", "date"),
    custom("custom_flag", "boolean"),
    custom("custom_pick", "select", {
      options: [
        { code: "o1", label: "Нэг" },
        { code: "o2", label: "Хоёр" },
      ],
    }),
    custom("custom_off", "text", { isEnabled: false }),
    ...system,
  ];
  it("accepts values that fit their columns, and null to clear", () => {
    expect(
      customValueErrors(cols, {
        custom_text: "abc",
        custom_long: "a\nb",
        custom_num: 12.5,
        custom_date: "2026-02-28",
        custom_flag: false,
        custom_pick: "o2",
      }),
    ).toEqual([]);
    expect(customValueErrors(cols, { custom_num: null })).toEqual([]);
  });
  it("refuses wrong types, unknown options, disabled and unknown columns", () => {
    const errors = customValueErrors(cols, {
      custom_text: "a\nb",
      custom_long: 5,
      custom_num: "5",
      custom_date: "2026-02-30",
      custom_flag: "yes",
      custom_pick: "o3",
      custom_off: "x",
      custom_nope: "x",
      dept: "x",
    });
    expect(errors).toHaveLength(9);
    expect(errors).toContain('"custom_pick" баганад ийм сонголт алга');
    expect(errors).toContain('"custom_off" нэмэлт багана энэ циклд алга');
    expect(errors).toContain('"dept" нэмэлт багана энэ циклд алга');
  });
  it("refuses text over the limits", () => {
    expect(customValueErrors(cols, { custom_text: "x".repeat(501) })).toHaveLength(1);
    expect(customValueErrors(cols, { custom_long: "x".repeat(4001) })).toHaveLength(1);
    expect(customValueErrors(cols, { custom_num: Infinity })).toHaveLength(1);
  });
});

describe("submit rules", () => {
  const item = (seq: number, values: Partial<ItemValues> = {}) => ({
    seq,
    ...complete,
    ...values,
  });

  it("needs at least one item and enough TOP items", () => {
    expect(submitErrors({ items: [], columns: system, topMin: 1 })).toEqual([
      "Дор хаяж нэг эрсдэл бүртгэнэ үү",
      "ТОП эрсдэл дор хаяж 1 байх ёстой (одоо 0)",
    ]);
    expect(submitErrors({ items: [item(1)], columns: system, topMin: 0 })).toEqual([]);
  });

  it("lists every missing required field by item № and column, in № order", () => {
    const errors = submitErrors({
      items: [item(2, { owner: "  " }), item(1, { likelihood: null, dept: "" })],
      columns: system,
      topMin: 0,
    });
    expect(errors).toEqual([
      '№1: "Газар, хэлтэс" бөглөөгүй байна',
      '№1: "Магадлал" бөглөөгүй байна',
      '№2: "Хариуцагч" бөглөөгүй байна',
    ]);
  });

  it("ignores optional, disabled and computed columns, and checks required custom ones", () => {
    const cols = [
      ...system,
      custom("custom_req", "boolean", { isRequired: true }),
      custom("custom_off", "text", { isRequired: true, isEnabled: false }),
    ];
    const done = item(1, { isTop: true, customValues: { custom_req: false } });
    expect(submitErrors({ items: [done], columns: cols, topMin: 1 })).toEqual([]);
    expect(missingColumns({ ...done, customValues: {} }, cols).map((c) => c.key)).toEqual([
      "custom_req",
    ]);
    // description and current_control are optional; level and grade are computed
    expect(missingColumns(complete, system)).toEqual([]);
  });

  it("counts TOP items against top_min", () => {
    const items = [item(1, { isTop: true }), item(2, { isTop: true }), item(3)];
    expect(submitErrors({ items, columns: system, topMin: 3 })).toEqual([
      "ТОП эрсдэл дор хаяж 3 байх ёстой (одоо 2)",
    ]);
    expect(submitErrors({ items, columns: system, topMin: 2 })).toEqual([]);
  });
});

describe("item patch body", () => {
  it("needs updatedAt and refuses unknown fields and bad values", () => {
    expect(itemPatchSchema.safeParse({ updatedAt: "t", risk: "x" }).success).toBe(true);
    expect(itemPatchSchema.safeParse({ risk: "x" }).success).toBe(false);
    expect(itemPatchSchema.safeParse({ updatedAt: "t", level: 5 }).success).toBe(false);
    expect(itemPatchSchema.safeParse({ updatedAt: "t", likelihood: 6 }).success).toBe(false);
    expect(itemPatchSchema.safeParse({ updatedAt: "t", dept: "a\nb" }).success).toBe(false);
    expect(itemPatchSchema.safeParse({ updatedAt: "t", dueDate: "2026-02-30" }).success).toBe(
      false,
    );
  });
  it("keeps the largest valid patch under the route's body cap", () => {
    const long = "ᠮ".repeat(4000);
    const body = {
      updatedAt: new Date().toISOString(),
      dept: "ᠮ".repeat(200),
      owner: "ᠮ".repeat(200),
      risk: long,
      cause: long,
      description: long,
      currentControl: long,
      action: long,
      customValues: Object.fromEntries(
        Array.from({ length: 60 }, (_, i) => [`custom_${"x".repeat(50)}${i}`.slice(0, 60), long]),
      ),
    };
    expect(itemPatchSchema.safeParse(body).success).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(ITEM_BODY_MAX);
  });
});

describe("autosave", () => {
  const base: RegisterItem = {
    ...empty,
    id: "i1",
    seq: 1,
    level: null,
    rank: null,
    grade: null,
    updatedAt: "t0",
  };
  type Call = { change: Record<string, unknown>; updatedAt: string };
  let calls: Call[];
  let respond: (r: ApiResult<{ item: RegisterItem }>) => void;
  let saved: { item: RegisterItem; unsent: unknown }[];
  let stale: string[];
  let errors: unknown[];

  const engine = () =>
    new ItemAutosave(
      {
        delayMs: 800,
        save: (_id, change, updatedAt) => {
          calls.push({ change, updatedAt });
          return new Promise((r) => (respond = r));
        },
        onSaved: (item, unsent) => saved.push({ item, unsent }),
        onStale: (m) => stale.push(m),
        onError: (e) => errors.push(e),
        onActiveChange: () => {},
      },
      [base],
    );
  const ok = (updatedAt: string, values: Partial<RegisterItem> = {}) =>
    ({ ok: true, status: 200, data: { item: { ...base, ...values, updatedAt } } }) as const;

  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    saved = [];
    stale = [];
    errors = [];
  });
  afterEach(() => vi.useRealTimers());

  it("waits for the debounce and merges changes into one save", async () => {
    const a = engine();
    a.change("i1", { risk: "a" });
    await vi.advanceTimersByTimeAsync(500);
    a.change("i1", { risk: "ab", customValues: { custom_x: 1 } });
    a.change("i1", { customValues: { custom_y: "y" } });
    await vi.advanceTimersByTimeAsync(799);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual([
      { change: { risk: "ab", customValues: { custom_x: 1, custom_y: "y" } }, updatedAt: "t0" },
    ]);
  });

  it("sends one save at a time, each with the updatedAt of the one before", async () => {
    const a = engine();
    a.change("i1", { risk: "a" });
    await vi.advanceTimersByTimeAsync(800);
    a.change("i1", { cause: "c" });
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(1); // the second waits for the first
    respond(ok("t1", { risk: "a" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(saved[0].unsent).toEqual({ cause: "c" }); // local edit kept over the server copy
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ change: { cause: "c" }, updatedAt: "t1" });
    respond(ok("t2"));
    await a.flushAll();
    expect(saved).toHaveLength(2);
    expect(a.hasUnsaved()).toBe(false);
  });

  it("stops saving after a 409 and keeps a failed change for the next try", async () => {
    const a = engine();
    a.change("i1", { risk: "a" });
    const p = a.flush("i1");
    respond({ ok: false, status: 0, message: "net", details: [] });
    await p;
    expect(errors).toHaveLength(1);
    // the failed change still counts as unsaved, so submit must not go ahead
    expect(a.hasUnsaved()).toBe(true);
    a.change("i1", { cause: "c" });
    const q = a.flush("i1");
    expect(calls[1].change).toEqual({ risk: "a", cause: "c" });
    respond({ ok: false, status: 409, message: "stale", details: [] });
    await q;
    expect(stale).toEqual(["stale"]);
    a.change("i1", { owner: "o" });
    await a.flushAll();
    expect(calls).toHaveLength(2);
  });

  it("applies and merges changes like the server", () => {
    expect(mergeChange({ customValues: { a: 1 } }, { customValues: { a: null, b: 2 } })).toEqual({
      customValues: { a: null, b: 2 },
    });
    const next = applyChange(
      { ...base, customValues: { a: 1, c: 3 } },
      { risk: "r", customValues: { a: null, b: 2 } },
    );
    expect(next.risk).toBe("r");
    expect(next.customValues).toEqual({ c: 3, b: 2 });
  });
});
