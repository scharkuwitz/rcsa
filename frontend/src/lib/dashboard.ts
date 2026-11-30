// Aggregations for the auditor's dashboard. Scores (level, rank, grade) come from the server; this
// only counts and sums them.
import type { DashboardData, DashboardItem, RefData } from "./types";

export type GradeCounts = Record<string, number>;

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The items the figures count: every register's (live view), or only those of sent registers. */
export function countedItems(data: DashboardData, sentOnly: boolean): DashboardItem[] {
  if (!sentOnly) return data.items;
  const sent = new Set(data.registers.filter((r) => r.status === "sent").map((r) => r.id));
  return data.items.filter((i) => sent.has(i.registerId));
}

export function gradeCounts(items: readonly DashboardItem[]): GradeCounts {
  const out: GradeCounts = {};
  for (const i of items) if (i.grade) out[i.grade] = (out[i.grade] ?? 0) + 1;
  return out;
}

export const levelSum = (items: readonly DashboardItem[]) =>
  items.reduce((a, i) => a + (i.level ?? 0), 0);

export interface TypeTotal {
  id: string;
  label: string;
  count: number;
  sum: number;
}

/**
 * Per risk type: count and Σ level, largest Σ first (ties: more risks first). Empty types dropped;
 * risks without a type come last under `untypedLabel` (id ""), so the rows add up to the totals.
 */
export function typeTotals(
  items: readonly DashboardItem[],
  ref: RefData,
  untypedLabel: string,
): TypeTotal[] {
  const out = ref.riskTypes
    .map((t) => {
      const of = items.filter((i) => i.typeId === t.id);
      return { id: t.id, label: t.label, count: of.length, sum: levelSum(of) };
    })
    .filter((t) => t.count > 0)
    .sort((a, b) => b.sum - a.sum || b.count - a.count);
  const untyped = items.filter((i) => !i.typeId);
  if (untyped.length > 0)
    out.push({ id: "", label: untypedLabel, count: untyped.length, sum: levelSum(untyped) });
  return out;
}

/** Count of items per matrix cell, keyed `likelihood-impact`. */
export function cellCounts(items: readonly DashboardItem[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) {
    if (i.likelihood == null || i.impact == null) continue;
    const k = `${i.likelihood}-${i.impact}`;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

export type RiskSort = "rank" | "level" | "impact" | "likelihood";

export interface RiskFilter {
  grades: string[];
  typeId: string;
  registerId: string;
  topOnly: boolean;
  cell: [number, number] | null;
  query: string;
}

export function filterRisks(items: readonly DashboardItem[], f: RiskFilter): DashboardItem[] {
  const q = f.query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!f.topOnly || i.isTop) &&
      (!f.grades.length || (i.grade != null && f.grades.includes(i.grade))) &&
      (!f.typeId || i.typeId === f.typeId) &&
      (!f.registerId || i.registerId === f.registerId) &&
      (!f.cell || (i.likelihood === f.cell[0] && i.impact === f.cell[1])) &&
      (!q || `${i.risk} ${i.dept} ${i.owner}`.toLowerCase().includes(q)),
  );
}

const KEYS: Record<RiskSort, (i: DashboardItem) => number> = {
  rank: (i) => (i.rank ?? 0) * 100 + (i.level ?? 0),
  level: (i) => (i.level ?? 0) * 100 + (i.rank ?? 0),
  impact: (i) => (i.impact ?? 0) * 1000 + (i.rank ?? 0),
  likelihood: (i) => (i.likelihood ?? 0) * 1000 + (i.rank ?? 0),
};

export function sortRisks(items: readonly DashboardItem[], by: RiskSort): DashboardItem[] {
  const key = KEYS[by];
  return [...items].sort((a, b) => key(b) - key(a));
}

/** "12%" of a total, or "—" when there is nothing to divide by. */
export const percent = (n: number, total: number) =>
  total ? `${Math.round((n / total) * 100)}%` : "—";
