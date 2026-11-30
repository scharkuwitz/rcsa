"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  cellCounts,
  countedItems,
  daysBetween,
  filterRisks,
  gradeCounts,
  levelSum,
  percent,
  sortRisks,
  typeTotals,
  type RiskSort,
} from "@/lib/dashboard";
import { formatDate, formatInt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";
import type { CycleStatus, DashboardData, DashboardItem, RefData } from "@/lib/types";
import { OverdueBadge } from "../register/badges";
import { GRADE_ORDER, GradeChip, GradeDot, gradeMark, gradeTint } from "../register/grade";
import { StatusChip, type LookupView } from "../status-chip";

const ROMAN = ["I", "II", "III"];
const LIMITS = [10, 20, 50, 0];
const t = mn.dashboard;

/** "Хэт аюултай эрсдэл /Critical risk/" → "Хэт аюултай эрсдэл". */
const gradeName = (ref: RefData, code: string) =>
  (ref.grades.find((g) => g.code === code)?.label ?? code).replace(/\s*\/[^/]*\/\s*$/, "");

export interface CycleTab {
  id: string;
  year: number;
  title: string;
  status: CycleStatus;
}

/**
 * The auditor's home: KPI tiles, the 5×5 matrix, totals by risk type, the companies table, the
 * company × type table and the filterable risk list of one cycle. "Зөвхөн илгээсэн" limits every
 * figure to sent registers; otherwise registers still being filled count too (live view).
 */
export function Dashboard({
  data,
  cycles,
  companyStatus,
}: {
  data: DashboardData;
  cycles: CycleTab[];
  companyStatus: Record<string, LookupView>;
}) {
  const hydrated = useHydrated();
  const [sentOnly, setSentOnly] = useState(false);
  const { cycle, ref, registers } = data;
  const items = useMemo(() => countedItems(data, sentOnly), [data, sentOnly]);
  const grades = gradeCounts(items);
  const total = items.length;
  const sent = registers.filter((r) => r.status === "sent").length;
  const overdue = registers.filter((r) => r.overdue).length;
  const top = items.filter((i) => i.isTop).length;
  const counted = (status: string) => !sentOnly || status === "sent";

  const days = daysBetween(data.today, cycle.dueDate);
  const dueTag =
    cycle.status !== "open" ? null : (
      <span
        className={`font-mono text-[11.5px] font-semibold ${
          days < 0 ? "text-bad" : days <= 7 ? "text-warn" : "text-ok"
        }`}
      >
        {days < 0 ? t.daysLate(-days) : t.daysLeft(days)}
      </span>
    );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.title}</h1>
          <p>
            {cycle.title} · {cycle.startDate} – {cycle.dueDate}
            {dueTag && <> · {dueTag}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="seg" aria-label={t.cycleTabs}>
            {cycles.map((c) => (
              <Link
                key={c.id}
                href={`/auditor?cycle=${c.id}`}
                title={c.title}
                aria-current={c.id === cycle.id ? "page" : undefined}
              >
                {c.year}
                {c.status === "open" && (
                  <span className="rounded-md bg-white/15 px-1.5 font-mono text-[11px] opacity-80">
                    {t.active}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            className="chip"
            aria-pressed={sentOnly}
            title={t.sentOnlyHint}
            disabled={!hydrated}
            onClick={() => setSentOnly((v) => !v)}
          >
            {t.sentOnly}
          </button>
        </div>
      </div>

      <div className="kpis" data-testid="kpis">
        <Kpi label={t.kpi.sent} testId="kpi-sent">
          {sent}
          <small>/{registers.length}</small>
          <Sub>
            {sent < registers.length ? t.kpi.waiting(registers.length - sent) : t.kpi.allSent}
          </Sub>
        </Kpi>
        <Kpi label={t.kpi.overdue} testId="kpi-overdue">
          <span className={overdue ? "text-bad" : ""}>{overdue}</span>
          <Sub>{t.kpi.overdueSub}</Sub>
        </Kpi>
        <Kpi label={t.kpi.total} testId="kpi-total">
          {total}
          <Sub>{t.kpi.totalSub(formatInt(levelSum(items)))}</Sub>
        </Kpi>
        {(["C", "H"] as const).map((g) => (
          <Kpi
            key={g}
            testId={`kpi-${g}`}
            label={
              <>
                <GradeDot refData={ref} code={g} />
                {gradeName(ref, g)}
              </>
            }
          >
            {grades[g] ?? 0}
            <Sub>{t.kpi.ofTotal(percent(grades[g] ?? 0, total))}</Sub>
          </Kpi>
        ))}
        <Kpi label={t.kpi.top} testId="kpi-top">
          {top}
          <Sub>{t.kpi.topSub}</Sub>
        </Kpi>
      </div>

      <Risks
        data={data}
        items={items}
        grades={grades}
        hydrated={hydrated}
        counted={counted}
        companyStatus={companyStatus}
      />
    </>
  );
}

function Kpi({
  label,
  testId,
  children,
}: {
  label: React.ReactNode;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div className="kpi" data-testid={testId}>
      <div className="k">{label}</div>
      <div className="v">{children}</div>
    </div>
  );
}

const Sub = ({ children }: { children: React.ReactNode }) => (
  <div className="s font-sans font-normal tracking-normal">{children}</div>
);

/** Everything below the KPI row; the matrix cell picked here filters the risk list. */
function Risks({
  data,
  items,
  grades,
  hydrated,
  counted,
  companyStatus,
}: {
  data: DashboardData;
  items: DashboardItem[];
  grades: Record<string, number>;
  hydrated: boolean;
  counted: (status: string) => boolean;
  companyStatus: Record<string, LookupView>;
}) {
  const router = useRouter();
  const { cycle, ref, registers } = data;
  const [typeScope, setTypeScope] = useState<"all" | "top">("all");
  const [cell, setCell] = useState<[number, number] | null>(null);
  const [gradeFilter, setGradeFilter] = useState<string[]>([]);
  const [typeId, setTypeId] = useState("");
  const [registerId, setRegisterId] = useState("");
  const [topOnly, setTopOnly] = useState(false);
  const [sort, setSort] = useState<RiskSort>("rank");
  const [limit, setLimit] = useState(20);
  const [query, setQuery] = useState("");

  const cells = cellCounts(items);
  const types = typeTotals(
    typeScope === "top" ? items.filter((i) => i.isTop) : items,
    ref,
    t.untyped,
  );
  const maxType = Math.max(1, ...types.map((x) => x.sum));
  const typeLabel = new Map(ref.riskTypes.map((x) => [x.id, x.label]));
  const responseLabel = new Map(ref.responseTypes.map((x) => [x.id, x.label]));
  const company = new Map(registers.map((r) => [r.id, r]));
  const registerHref = (id: string) => `/auditor/cycles/${cycle.id}/companies/${id}`;
  const scale = (kind: string, score: number) =>
    ref.scales.find((s) => s.kind === kind && s.score === score)?.label ?? "";

  const filtered = sortRisks(
    filterRisks(items, { grades: gradeFilter, typeId, registerId, topOnly, cell, query }),
    sort,
  );
  const shown = limit ? filtered.slice(0, limit) : filtered;

  // Company × type: Σ level (count) for the types that have any risk; risks without a type get
  // their own column so the columns add up to the totals.
  const usedTypes = ref.riskTypes
    .filter((x) => items.some((i) => i.typeId === x.id))
    .map((x) => ({ id: x.id, label: x.label.replace(/ эрсдэл$/, "") }));
  if (items.some((i) => !i.typeId)) usedTypes.push({ id: "", label: t.untyped });
  const byCompanyType = new Map<string, { n: number; sum: number }>();
  for (const i of items) {
    const k = `${i.registerId}|${i.typeId ?? ""}`;
    const v = byCompanyType.get(k) ?? { n: 0, sum: 0 };
    v.n += 1;
    v.sum += i.level ?? 0;
    byCompanyType.set(k, v);
  }
  const maxCell = Math.max(1, ...[...byCompanyType.values()].map((v) => v.sum));

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="matrix-h">
          <div className="card-head">
            <div>
              <h2 id="matrix-h">{t.matrix}</h2>
              <div className="sub">{t.matrixSub}</div>
            </div>
          </div>
          <div className="card-body">
            <div className="hm" data-testid="dashboard-matrix">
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
                    const c = ref.matrixCells.find((m) => m.likelihood === l && m.impact === i);
                    const n = cells.get(`${l}-${i}`) ?? 0;
                    const on = cell?.[0] === l && cell?.[1] === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={!hydrated}
                        className={`cell ${gradeTint(ref, c?.gradeCode ?? null)} ${n ? "" : "zero"}`}
                        aria-pressed={on}
                        aria-label={t.cell(l, i, n, `${c?.gradeCode} (${c?.rank})`)}
                        title={t.cell(l, i, n, `${c?.gradeCode} (${c?.rank})`)}
                        onClick={() => setCell(on ? null : [l, i])}
                      >
                        <span className="n">{n}</span>
                        <span className="r">
                          {c?.gradeCode}({c?.rank})
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-3">
              <span>{t.matrixAxis}</span>
              <div className="flex flex-wrap gap-3 text-[11.5px] text-ink-2">
                {GRADE_ORDER.map((g) => (
                  <span key={g} className="flex items-center gap-1.5">
                    <GradeDot refData={ref} code={g} />
                    {g} {gradeName(ref, g)} · {grades[g] ?? 0}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="types-h">
          <div className="card-head">
            <div>
              <h2 id="types-h">{t.byType}</h2>
              <div className="sub">{t.byTypeSub}</div>
            </div>
            <div className="seg">
              {(["all", "top"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!hydrated}
                  aria-pressed={typeScope === s}
                  onClick={() => setTypeScope(s)}
                >
                  {s === "all" ? t.all : "ТОП"}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body" data-testid="type-totals">
            {types.length === 0 ? (
              <div className="empty">{t.noRisks}</div>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {types.map((x, k) => (
                  <li
                    key={x.id}
                    className="grid grid-cols-[22px_minmax(0,1fr)_64px_40px] items-center gap-x-2 gap-y-1 text-xs"
                  >
                    <span className="font-mono text-[10.5px] font-bold text-pri">
                      {x.id ? (ROMAN[k] ?? "") : ""}
                    </span>
                    <span className="truncate text-ink-2" title={x.label}>
                      {x.label}
                    </span>
                    <span className="text-right font-mono font-semibold">{formatInt(x.sum)}</span>
                    <span className="text-right font-mono text-[11px] text-ink-3">{x.count}</span>
                    <span className="col-start-2 h-[5px] overflow-hidden rounded-full bg-line">
                      <i
                        className="block h-full rounded-full bg-pri"
                        style={{ width: `${(x.sum / maxType) * 100}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>

      <section className="card" aria-labelledby="companies-h">
        <div className="card-head">
          <div>
            <h2 id="companies-h">{t.companies}</h2>
            <div className="sub">{t.companiesSub}</div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl" data-testid="dashboard-companies">
            <thead>
              <tr>
                <th>{t.col.company}</th>
                <th>{t.col.status}</th>
                <th className="num">{t.col.items}</th>
                <th className="num">{t.col.top}</th>
                <th className="num">{t.col.sum}</th>
                <th>{t.col.grades}</th>
                {GRADE_ORDER.map((g) => (
                  <th key={g} className="num">
                    {g}
                  </th>
                ))}
                <th>{t.col.updated}</th>
                <th>{t.col.submitted}</th>
              </tr>
            </thead>
            <tbody>
              {registers.map((r) => {
                const own = data.items.filter((i) => i.registerId === r.id);
                const show = counted(r.status);
                const g = gradeCounts(own);
                const scored = GRADE_ORDER.reduce((a, k) => a + (g[k] ?? 0), 0);
                const topN = own.filter((i) => i.isTop).length;
                const dash = <span className="text-ink-3">—</span>;
                return (
                  <tr
                    key={r.id}
                    className="cursor-pointer"
                    data-register={r.id}
                    onClick={() => router.push(registerHref(r.id))}
                  >
                    <td className="min-w-44 font-medium">
                      <Link href={registerHref(r.id)} onClick={(e) => e.stopPropagation()}>
                        {r.companyName}
                      </Link>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusChip lookup={companyStatus[r.status]} code={r.status} />
                        {r.overdue && cycle.status === "open" && <OverdueBadge />}
                      </div>
                    </td>
                    <td className="num">{show ? own.length : dash}</td>
                    <td className="num">
                      {show ? (
                        <span className={topN >= cycle.topMin ? "text-ok" : ""}>
                          {topN}/{cycle.topMin}
                        </span>
                      ) : (
                        dash
                      )}
                    </td>
                    <td className="num">{show ? formatInt(levelSum(own)) : dash}</td>
                    <td>
                      {show && scored ? (
                        <div className="stack">
                          {GRADE_ORDER.map((k) =>
                            g[k] ? (
                              <i
                                key={k}
                                className={gradeMark(ref, k)}
                                style={{ width: `${(g[k] / scored) * 100}%` }}
                              />
                            ) : null,
                          )}
                        </div>
                      ) : (
                        dash
                      )}
                    </td>
                    {GRADE_ORDER.map((k) => (
                      <td key={k} className="num">
                        {show ? (g[k] ?? 0) : dash}
                      </td>
                    ))}
                    <td className="font-mono text-[11.5px] whitespace-nowrap text-ink-2">
                      {formatDate(r.lastItemAt)}
                    </td>
                    <td className="font-mono text-[11.5px] whitespace-nowrap text-ink-2">
                      {formatDate(r.submittedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {items.length > 0 && (
        <section className="card" aria-labelledby="ctype-h">
          <div className="card-head">
            <div>
              <h2 id="ctype-h">{t.typeMatrix}</h2>
              <div className="sub">{t.typeMatrixSub}</div>
            </div>
          </div>
          <div className="overflow-x-auto p-4">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr>
                  <th className="border border-line-2 bg-app px-2 py-1.5 text-left text-[10.5px] font-semibold text-ink-2">
                    {t.col.company}
                  </th>
                  {usedTypes.map((x) => (
                    <th
                      key={x.id}
                      className="border border-line-2 bg-app px-2 py-1.5 text-[10.5px] leading-tight font-semibold text-ink-2"
                    >
                      {x.label}
                    </th>
                  ))}
                  <th className="border border-line-2 bg-app px-2 py-1.5 text-[10.5px] font-semibold text-ink-2">
                    {t.col.total}
                  </th>
                </tr>
              </thead>
              <tbody>
                {registers
                  .filter((r) => counted(r.status))
                  .map((r) => {
                    const own = items.filter((i) => i.registerId === r.id);
                    return (
                      <tr key={r.id}>
                        <td className="border border-line-2 px-2 py-1.5 font-medium whitespace-nowrap">
                          {r.shortName}
                        </td>
                        {usedTypes.map((x) => {
                          const v = byCompanyType.get(`${r.id}|${x.id}`);
                          return (
                            <td
                              key={x.id}
                              className="border border-line-2 px-2 py-1.5 text-center font-mono"
                              style={
                                v
                                  ? { background: `rgb(176 74 62 / ${(v.sum / maxCell) * 0.5})` }
                                  : undefined
                              }
                              title={v ? `${v.n}` : undefined}
                            >
                              {v && (
                                <>
                                  {v.sum}
                                  <span className="text-[9.5px] text-ink-3"> ({v.n})</span>
                                </>
                              )}
                            </td>
                          );
                        })}
                        <td className="border border-line-2 px-2 py-1.5 text-center font-mono font-semibold">
                          {formatInt(levelSum(own))}
                          <span className="text-[9.5px] font-normal text-ink-3">
                            {" "}
                            ({own.length})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                <tr className="bg-app font-semibold">
                  <td className="border border-line-2 px-2 py-1.5">{t.col.total}</td>
                  {usedTypes.map((x) => {
                    const of = items.filter((i) => (i.typeId ?? "") === x.id);
                    return (
                      <td
                        key={x.id}
                        className="border border-line-2 px-2 py-1.5 text-center font-mono"
                      >
                        {formatInt(levelSum(of))}
                        <span className="text-[9.5px] font-normal text-ink-3"> ({of.length})</span>
                      </td>
                    );
                  })}
                  <td className="border border-line-2 px-2 py-1.5 text-center font-mono">
                    {formatInt(levelSum(items))}
                    <span className="text-[9.5px] font-normal text-ink-3"> ({items.length})</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="risks-h">
        <div className="card-head">
          <div>
            <h2 id="risks-h">{t.risks}</h2>
            <div className="sub">{t.risksSub}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {GRADE_ORDER.map((g) => (
              <button
                key={g}
                type="button"
                className="chip"
                disabled={!hydrated}
                aria-pressed={gradeFilter.includes(g)}
                aria-label={`${g} ${gradeName(ref, g)}`}
                onClick={() =>
                  setGradeFilter((f) => (f.includes(g) ? f.filter((x) => x !== g) : [...f, g]))
                }
              >
                <GradeDot refData={ref} code={g} />
                {g}
              </button>
            ))}
            <select
              className="fsel"
              aria-label={t.sort.rank}
              value={sort}
              disabled={!hydrated}
              onChange={(e) => setSort(e.target.value as RiskSort)}
            >
              {(Object.keys(t.sort) as RiskSort[]).map((k) => (
                <option key={k} value={k}>
                  {t.sort[k]}
                </option>
              ))}
            </select>
            <select
              className="fsel"
              aria-label={t.allTypes}
              value={typeId}
              disabled={!hydrated}
              onChange={(e) => setTypeId(e.target.value)}
            >
              <option value="">{t.allTypes}</option>
              {ref.riskTypes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
            <select
              className="fsel"
              aria-label={t.allCompanies}
              value={registerId}
              disabled={!hydrated}
              onChange={(e) => setRegisterId(e.target.value)}
            >
              <option value="">{t.allCompanies}</option>
              {registers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.companyName}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="chip"
              disabled={!hydrated}
              aria-pressed={topOnly}
              onClick={() => setTopOnly((v) => !v)}
            >
              {t.topOnly}
            </button>
            <select
              className="fsel"
              aria-label={t.limit(20)}
              value={limit}
              disabled={!hydrated}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              {LIMITS.map((n) => (
                <option key={n} value={n}>
                  {t.limit(n)}
                </option>
              ))}
            </select>
            <input
              className="fsel w-36"
              type="search"
              placeholder={t.search}
              aria-label={t.search}
              value={query}
              disabled={!hydrated}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        {cell && (
          <div className="note note-info mx-4 mt-3 flex items-center gap-3">
            <span>{t.cellFilter(cell[0], cell[1])}</span>
            <button
              type="button"
              className="ml-auto font-semibold text-pri hover:text-pri-h"
              onClick={() => setCell(null)}
            >
              {t.clear}
            </button>
          </div>
        )}
        {shown.length === 0 ? (
          <div className="empty">{t.noRisks}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl" data-testid="dashboard-risks">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>{t.risk.grade}</th>
                  <th>{t.risk.risk}</th>
                  <th>{t.risk.company}</th>
                  <th>{t.risk.type}</th>
                  <th className="num" title={mn.reference.likelihood}>
                    {t.risk.likelihood}
                  </th>
                  <th className="num" title={mn.reference.impact}>
                    {t.risk.impact}
                  </th>
                  <th className="num">{t.risk.level}</th>
                  <th>{t.risk.response}</th>
                  <th>{t.risk.owner}</th>
                  <th>{t.risk.top}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i, k) => {
                  const r = company.get(i.registerId);
                  return (
                    <tr
                      key={i.id}
                      className="cursor-pointer"
                      onClick={() => router.push(registerHref(i.registerId))}
                    >
                      <td className="num text-ink-3">{k + 1}</td>
                      <td>
                        <GradeChip refData={ref} grade={i.grade} rank={i.rank} />
                      </td>
                      <td className="max-w-[420px] min-w-56 leading-snug font-medium">
                        <Link
                          href={registerHref(i.registerId)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {i.risk || <span className="text-ink-3">—</span>}
                        </Link>
                        {i.dept && <div className="text-[11.5px] text-ink-3">{i.dept}</div>}
                      </td>
                      <td className="min-w-36 text-[11.5px] text-ink-2">{r?.companyName}</td>
                      <td className="min-w-32 text-[11.5px] text-ink-2">
                        {typeLabel.get(i.typeId ?? "") ?? "—"}
                      </td>
                      <td className="num">{i.likelihood ?? "—"}</td>
                      <td className="num">{i.impact ?? "—"}</td>
                      <td className="num font-bold">{i.level ?? "—"}</td>
                      <td className="min-w-36 text-[11.5px] text-ink-2">
                        {responseLabel.get(i.responseTypeId ?? "") ?? "—"}
                      </td>
                      <td className="min-w-28 text-[11.5px] text-ink-2">{i.owner || "—"}</td>
                      <td>
                        <Star
                          aria-label={i.isTop ? "ТОП" : undefined}
                          aria-hidden={!i.isTop}
                          className={`h-4 w-4 ${i.isTop ? "fill-[#d0a21a] text-[#d0a21a]" : "text-line"}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-line-2 px-4 py-2.5 text-[13px] text-ink-3">
          {t.shown(filtered.length, shown.length)}
        </div>
      </section>
    </>
  );
}
