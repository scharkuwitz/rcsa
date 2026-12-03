import { CardGrid, CycleCard, Progress } from "@/components/cycle-card";
import { NewCycleButton } from "@/components/cycles/new-cycle-button";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { StatusChip } from "@/components/status-chip";
import { ulaanbaatarDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups, requirePageUser } from "@/lib/api";
import type { CycleListItem } from "@/lib/types";

export const metadata = { title: `${mn.cycles.title} | ${mn.appName}` };

const ORDER = { draft: 0, open: 1, closed: 2 } as const;

/** Cycle setup: drafts first, then open, then closed; newest year first within each. */
export default async function CyclesPage() {
  await requirePageUser("group_auditor");
  const [{ cycles }, lookups] = await Promise.all([
    apiGet<{ cycles: CycleListItem[] }>("/api/cycles"),
    getLookups(),
  ]);
  const { cycle_status: cycleStatus, cycle_company_status: companyStatus } = lookups;
  const companyOrder = Object.keys(companyStatus);
  const sorted = [...cycles].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.year - a.year);
  const t = mn.cycles;
  // As in the sketch, a new cycle is for the year after the latest one (this year when none exist).
  const nextYear = cycles.length
    ? Math.min(2100, Math.max(...cycles.map((c) => c.year)) + 1)
    : Number(ulaanbaatarDate().slice(0, 4));

  return (
    <>
      <RefreshOnReturn />
      <div className="page-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.sub}</p>
        </div>
        <NewCycleButton year={nextYear} />
      </div>
      {cycles.length === 0 ? (
        <div className="card empty">{t.empty}</div>
      ) : (
        <CardGrid data-testid="cycle-list">
          {sorted.map((c) => {
            const sent = c.companiesByStatus.sent ?? 0;
            return (
              <CycleCard
                key={c.id}
                href={`/auditor/cycles/${c.id}`}
                data-cycle={c.id}
                year={c.year}
                title={c.title}
                badges={<StatusChip lookup={cycleStatus[c.status]} code={c.status} />}
                meta={[
                  [
                    mn.archive.period,
                    <span key="d" className="font-mono whitespace-nowrap">
                      {c.startDate} – {c.dueDate}
                    </span>,
                  ],
                  [
                    t.companies,
                    <span key="c" className="flex flex-wrap items-center gap-1">
                      <span className="mr-1">{c.companyCount}</span>
                      {c.status !== "draft" &&
                        companyOrder
                          .filter((s) => c.companiesByStatus[s])
                          .map((s) => (
                            <StatusChip
                              key={s}
                              lookup={companyStatus[s]}
                              code={s}
                              count={c.companiesByStatus[s]}
                            />
                          ))}
                    </span>,
                  ],
                ]}
                footer={
                  c.status === "draft" ? (
                    <span className="text-ink-3">{t.notSent}</span>
                  ) : (
                    <>
                      <span>
                        {t.sentProgress}{" "}
                        <b>
                          {sent}/{c.companyCount}
                        </b>
                      </span>
                      <Progress share={c.companyCount ? sent / c.companyCount : 0} />
                    </>
                  )
                }
              />
            );
          })}
        </CardGrid>
      )}
    </>
  );
}
