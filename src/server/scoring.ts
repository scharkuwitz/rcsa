// Server-side risk scoring. The 5x5 matrix is non-linear (rank != level), so rank and grade are
// looked up in the cycle's pinned reference version, never calculated.

export interface MatrixCell {
  likelihood: number;
  impact: number;
  rank: number;
  gradeCode: string;
}

/** The part of a RefVersion that scoring needs. */
export interface ScoringRef {
  matrixCells: readonly MatrixCell[];
}

export interface Score {
  level: number;
  rank: number;
  grade: string;
}

export type ScoreResult = Score | { level: null; rank: null; grade: null };

const NULL_SCORE = { level: null, rank: null, grade: null } as const;

function assertScale(name: string, value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new RangeError(`${name} must be an integer between 1 and 5, got ${value}`);
  }
}

/**
 * level = likelihood x impact; rank and grade come from the matrix cell.
 * If likelihood or impact is missing, all three are null. Values outside 1..5 throw, because the
 * API validates input before it gets here.
 */
export function computeScore(
  ref: ScoringRef,
  likelihood: number | null | undefined,
  impact: number | null | undefined,
): ScoreResult {
  if (likelihood == null || impact == null) return { ...NULL_SCORE };
  assertScale("likelihood", likelihood);
  assertScale("impact", impact);

  const cell = ref.matrixCells.find((c) => c.likelihood === likelihood && c.impact === impact);
  if (!cell) {
    throw new Error(`Matrix has no cell for likelihood ${likelihood} and impact ${impact}`);
  }
  return { level: likelihood * impact, rank: cell.rank, grade: cell.gradeCode };
}

/** Display format used in the UI and the Excel export: grade + rank, e.g. `M (13)`. */
export function formatGrade(grade: string | null, rank: number | null): string {
  return grade == null || rank == null ? "" : `${grade} (${rank})`;
}
