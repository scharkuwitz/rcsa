import { mn } from "@/lib/i18n/mn";
import { GRADE_ORDER } from "./register/grade";

/**
 * A full-width stacked bar of risks per grade with the counts as a legend below it. Unscored risks
 * (key "") get a gray segment, so the bar covers every risk the card counts.
 */
export function GradeStack({ counts }: { counts: Record<string, number> }) {
  const unscored = counts[""] ?? 0;
  const total = GRADE_ORDER.reduce((a, g) => a + (counts[g] ?? 0), unscored);
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="stack h-2.5">
        {GRADE_ORDER.map((g) =>
          counts[g] ? (
            <i key={g} className={`mark-${g}`} style={{ width: `${(counts[g] / total) * 100}%` }} />
          ) : null,
        )}
        {unscored > 0 && (
          <i className="bg-ink-3/35" style={{ width: `${(unscored / total) * 100}%` }} />
        )}
      </div>
      <div className="flex flex-wrap gap-3 text-[11.5px] text-ink-2">
        {GRADE_ORDER.map((g) => (
          <span key={g} className="flex items-center gap-1.5">
            <i aria-hidden className={`gdot mark-${g}`} />
            {g} {counts[g] ?? 0}
          </span>
        ))}
        {unscored > 0 && (
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="gdot bg-ink-3/35" />
            {mn.archive.unscored} {unscored}
          </span>
        )}
      </div>
    </div>
  );
}
