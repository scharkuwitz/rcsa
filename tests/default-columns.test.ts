import { describe, expect, it } from "vitest";
import { defaultColumns } from "@/server/defaultColumns";

const byKey = Object.fromEntries(defaultColumns.map((c) => [c.key, c]));

describe("defaultColumns", () => {
  it("has the 15 template columns with unique keys and sequential order", () => {
    expect(defaultColumns).toHaveLength(15);
    expect(new Set(defaultColumns.map((c) => c.key)).size).toBe(15);
    expect(defaultColumns.map((c) => c.order)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it("marks every template column as a system column", () => {
    expect(defaultColumns.every((c) => c.isSystem)).toBe(true);
  });

  it("locks type, risk, likelihood, impact and is_top", () => {
    const locked = defaultColumns.filter((c) => c.isLocked).map((c) => c.key);
    expect(locked.sort()).toEqual(["impact", "is_top", "likelihood", "risk", "type_id"].sort());
  });

  it("keeps locked columns enabled; locked columns other than is_top are required", () => {
    for (const c of defaultColumns.filter((c) => c.isLocked)) {
      expect(c.isEnabled).toBe(true);
      expect(c.isRequired).toBe(c.key !== "is_top");
    }
  });

  it("requires the documented columns", () => {
    const required = defaultColumns.filter((c) => c.isRequired).map((c) => c.key);
    expect(required.sort()).toEqual(
      [
        "action",
        "cause",
        "dept",
        "impact",
        "likelihood",
        "owner",
        "response_type_id",
        "risk",
        "type_id",
      ].sort(),
    );
  });

  it("leaves optional: description, current_control, level, grade, due_date, is_top", () => {
    for (const k of ["description", "current_control", "level", "grade", "due_date", "is_top"]) {
      expect(byKey[k].isRequired).toBe(false);
    }
  });

  it("disables due_date by default and nothing else", () => {
    expect(defaultColumns.filter((c) => !c.isEnabled).map((c) => c.key)).toEqual(["due_date"]);
  });

  it("types level and grade as computed and likelihood and impact as score", () => {
    expect(byKey.level.dataType).toBe("computed");
    expect(byKey.grade.dataType).toBe("computed");
    expect(byKey.likelihood.dataType).toBe("score");
    expect(byKey.impact.dataType).toBe("score");
  });

  it("only uses the allowed sections", () => {
    const sections = new Set(["definition", "assessment", "response", "custom"]);
    expect(defaultColumns.every((c) => sections.has(c.section))).toBe(true);
  });

  it("carries the Аргачлал help text for the documented columns", () => {
    for (const k of Object.keys(byKey).filter((k) => k !== "is_top" && k !== "due_date")) {
      expect(byKey[k].help, k).toBeTruthy();
    }
  });
});
