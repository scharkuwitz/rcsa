import type { RefData } from "@/lib/types";
import { formatGrade } from "@/lib/register";

// RefGrade.color → classes from globals.css: a tint (chips, matrix cells) and a solid mark (bars).
const TINT: Record<string, string> = {
  green: "tint-L",
  yellow: "tint-M",
  orange: "tint-H",
  red: "tint-C",
};
const MARK: Record<string, string> = {
  green: "mark-L",
  yellow: "mark-M",
  orange: "mark-H",
  red: "mark-C",
};

/** Grade codes from the most to the least severe (the codes stay English: C, H, M, L). */
export const GRADE_ORDER = ["C", "H", "M", "L"] as const;

export function gradeColor(ref: RefData, code: string | null): string {
  return ref.grades.find((g) => g.code === code)?.color ?? "";
}
export const gradeTint = (ref: RefData, code: string | null) =>
  TINT[gradeColor(ref, code)] ?? "bg-app text-ink-2";
export const gradeMark = (ref: RefData, code: string | null) =>
  MARK[gradeColor(ref, code)] ?? "bg-ink-3";

/** Grade and rank, e.g. `M (13)`, colored by the grade; "—" when not scored yet. */
export function GradeChip({
  refData: ref,
  grade,
  rank,
}: {
  refData: RefData;
  grade: string | null;
  rank: number | null;
}) {
  if (grade == null || rank == null) return <span className="text-ink-3">—</span>;
  const g = ref.grades.find((x) => x.code === grade);
  return (
    <span
      className={`gr ${gradeTint(ref, grade)}`}
      title={g ? `${g.label}: ${g.description}` : undefined}
      data-grade={grade}
    >
      {formatGrade(grade, rank)}
    </span>
  );
}

/** A grade's solid marker with its letter beside it (identity is never color alone). */
export function GradeDot({ refData, code }: { refData: RefData; code: string }) {
  return <i aria-hidden className={`gdot ${gradeMark(refData, code)}`} />;
}

/**
 * The 5×5 risk matrix of the cycle's reference version: likelihood 5 on top, impact 1→5 left to
 * right, each cell showing grade and rank. The item's cell is highlighted; when editable, clicking a
 * cell sets both likelihood and impact.
 */
export function RiskMatrix({
  refData: ref,
  likelihood,
  impact,
  likelihoodLabel,
  impactLabel,
  onPick,
}: {
  refData: RefData;
  likelihood: number | null;
  impact: number | null;
  likelihoodLabel: string;
  impactLabel: string;
  onPick?: (likelihood: number, impact: number) => void;
}) {
  const scale = (kind: string, score: number) =>
    ref.scales.find((s) => s.kind === kind && s.score === score)?.label ?? "";
  return (
    <div className="flex flex-col gap-1" data-testid="risk-matrix">
      <div className="hm">
        <div />
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="ax">
            {i}
            <br />
            {scale("impact", i)}
          </div>
        ))}
        {[5, 4, 3, 2, 1].map((l) => (
          <div key={l} className="contents">
            <div className="ax y">
              {l} · {scale("probability", l)}
            </div>
            {[1, 2, 3, 4, 5].map((i) => {
              const cell = ref.matrixCells.find((c) => c.likelihood === l && c.impact === i);
              const selected = l === likelihood && i === impact;
              const text = cell ? `${cell.gradeCode} (${cell.rank})` : "";
              const label = `${likelihoodLabel} ${l}, ${impactLabel} ${i}: ${text}`;
              const cls = `cell ${gradeTint(ref, cell?.gradeCode ?? null)} ${
                selected ? "" : likelihood != null && impact != null ? "opacity-70" : ""
              }`;
              const body = (
                <>
                  <span className="n text-[13px]">{cell?.gradeCode}</span>
                  <span className="r">{cell?.rank}</span>
                </>
              );
              return onPick ? (
                <button
                  key={i}
                  type="button"
                  className={cls}
                  aria-label={label}
                  aria-pressed={selected}
                  onClick={() => onPick(l, i)}
                >
                  {body}
                </button>
              ) : (
                <div
                  key={i}
                  className={cls}
                  aria-label={label}
                  data-selected={selected || undefined}
                >
                  {body}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-[10.5px] text-ink-3">
        ↑ {likelihoodLabel} · {impactLabel} →
      </p>
    </div>
  );
}
