import { describe, expect, it } from "vitest";
import { matrixCells } from "../prisma/seed-data/ref-v1";
import { computeScore, formatGrade } from "@/server/scoring";

const ref = { matrixCells };

// Independent copy of the matrix from the Лавлагаа sheet (rows are likelihood 5..1, columns are
// impact 1..5), so the test fails if the seed data drifts.
const expectedMatrix: Record<number, string[]> = {
  5: ["M11", "H16", "H20", "C23", "C25"],
  4: ["M7", "M12", "H17", "H21", "C24"],
  3: ["L4", "M8", "M13", "H18", "H22"],
  2: ["L2", "L5", "M9", "M14", "H19"],
  1: ["L1", "L3", "L6", "M10", "M15"],
};

describe("computeScore", () => {
  const cases = Object.entries(expectedMatrix).flatMap(([l, row]) =>
    row.map((cell, i) => ({
      likelihood: Number(l),
      impact: i + 1,
      grade: cell[0],
      rank: Number(cell.slice(1)),
    })),
  );

  it("covers all 25 cells", () => {
    expect(cases).toHaveLength(25);
  });

  it.each(cases)("L$likelihood x I$impact -> $grade ($rank)", (c) => {
    expect(computeScore(ref, c.likelihood, c.impact)).toEqual({
      level: c.likelihood * c.impact,
      rank: c.rank,
      grade: c.grade,
    });
  });

  it("uses every rank 1..25 exactly once", () => {
    const ranks = cases.map((c) => c.rank).sort((a, b) => a - b);
    expect(ranks).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it("rank is not level: L3 x I3 has level 9 but rank 13", () => {
    expect(computeScore(ref, 3, 3)).toEqual({ level: 9, rank: 13, grade: "M" });
  });

  it.each([
    [null, 3],
    [3, null],
    [null, null],
    [undefined, 2],
    [2, undefined],
  ])("returns all nulls when likelihood=%s impact=%s", (l, i) => {
    expect(computeScore(ref, l, i)).toEqual({ level: null, rank: null, grade: null });
  });

  it.each([
    [0, 3],
    [3, 6],
    [-1, 1],
    [2.5, 2],
  ])("throws RangeError for out-of-range input (%s, %s)", (l, i) => {
    expect(() => computeScore(ref, l, i)).toThrow(RangeError);
  });

  it("throws when the matrix has no matching cell", () => {
    expect(() => computeScore({ matrixCells: [] }, 1, 1)).toThrow(/no cell/);
  });
});

describe("formatGrade", () => {
  it("formats grade and rank", () => {
    expect(formatGrade("M", 13)).toBe("M (13)");
  });
  it("is empty without a score", () => {
    expect(formatGrade(null, null)).toBe("");
  });
});
