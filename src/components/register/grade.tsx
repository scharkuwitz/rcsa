import type { RefData } from "@/server/cycleCompanies";
import { formatGrade } from "@/server/scoring";

// RefGrade.color → full Tailwind class names (not built from parts, so Tailwind sees them).
const CHIP: Record<string, string> = {
  green: "bg-green-100 text-green-900 ring-green-300",
  yellow: "bg-yellow-100 text-yellow-900 ring-yellow-300",
  orange: "bg-orange-100 text-orange-900 ring-orange-300",
  red: "bg-red-100 text-red-900 ring-red-300",
};
const CELL: Record<string, string> = {
  green: "bg-green-200 text-green-950",
  yellow: "bg-yellow-200 text-yellow-950",
  orange: "bg-orange-300 text-orange-950",
  red: "bg-red-400 text-red-950",
};

export function gradeColor(ref: RefData, code: string | null): string {
  return ref.grades.find((g) => g.code === code)?.color ?? "";
}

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
  if (grade == null || rank == null) return <span className="text-neutral-400">—</span>;
  const g = ref.grades.find((x) => x.code === grade);
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ${CHIP[g?.color ?? ""] ?? CHIP.green}`}
      title={g ? `${g.label}: ${g.description}` : undefined}
      data-grade={grade}
    >
      {formatGrade(grade, rank)}
    </span>
  );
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
    ref.scales.find((s) => s.kind === kind && s.score === score)?.label ?? String(score);
  return (
    <div className="flex flex-col gap-1" data-testid="risk-matrix">
      <div className="grid grid-cols-[auto_repeat(5,minmax(0,1fr))] gap-0.5 text-center text-xs">
        {[5, 4, 3, 2, 1].map((l) => (
          <div key={l} className="contents">
            <div
              className="flex items-center justify-end pr-1 text-neutral-600"
              title={scale("probability", l)}
            >
              {l}
            </div>
            {[1, 2, 3, 4, 5].map((i) => {
              const cell = ref.matrixCells.find((c) => c.likelihood === l && c.impact === i);
              const selected = l === likelihood && i === impact;
              const label = `${likelihoodLabel} ${l}, ${impactLabel} ${i}: ${cell ? `${cell.gradeCode} (${cell.rank})` : ""}`;
              const cls = `rounded py-1.5 font-medium ${CELL[gradeColor(ref, cell?.gradeCode ?? null)] ?? ""} ${
                selected ? "ring-3 ring-neutral-900" : "opacity-80"
              }`;
              return onPick ? (
                <button
                  key={i}
                  type="button"
                  className={`${cls} hover:opacity-100`}
                  aria-label={label}
                  aria-pressed={selected}
                  onClick={() => onPick(l, i)}
                >
                  {cell?.rank}
                </button>
              ) : (
                <div
                  key={i}
                  className={cls}
                  aria-label={label}
                  data-selected={selected || undefined}
                >
                  {cell?.rank}
                </div>
              );
            })}
          </div>
        ))}
        <div />
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="text-neutral-600" title={scale("impact", i)}>
            {i}
          </div>
        ))}
      </div>
      <p className="text-xs text-neutral-500">
        ↑ {likelihoodLabel} · → {impactLabel}
      </p>
    </div>
  );
}
