import { CardGrid, CycleCard } from "@/components/cycle-card";
import { GradeStack } from "@/components/grade-stack";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { StatusChip } from "@/components/status-chip";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups, requirePageUser } from "@/lib/api";
import type { CycleListItem } from "@/lib/types";

export const metadata = { title: `${mn.archive.title} | ${mn.appName}` };

/** Closed cycles; each opens its dashboard. */
export default async function AuditorArchive() {
  await requirePageUser("group_auditor");
  const [{ cycles }, lookups] = await Promise.all([
    apiGet<{ cycles: CycleListItem[] }>("/api/cycles"),
    getLookups(),
  ]);
  const closed = cycles.filter((c) => c.status === "closed");
  const t = mn.archive;
  return (
    <>
      <RefreshOnReturn />
      <div className="page-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.auditorSub}</p>
        </div>
      </div>
      {closed.length === 0 ? (
        <div className="card empty">{t.empty}</div>
      ) : (
        <CardGrid data-testid="archive-list">
          {closed.map((c) => {
            const risks = Object.values(c.itemsByGrade).reduce((a, n) => a + n, 0);
            return (
              <CycleCard
                key={c.id}
                href={`/auditor?cycle=${c.id}`}
                data-cycle={c.id}
                year={c.year}
                title={c.title}
                badges={<StatusChip lookup={lookups.cycle_status[c.status]} code={c.status} />}
                meta={[
                  [
                    t.period,
                    <span
                      key="p"
                      className="font-mono whitespace-nowrap"
                    >{`${c.startDate} – ${c.dueDate}`}</span>,
                  ],
                  [t.companies, c.companyCount],
                  [t.risks, risks],
                ]}
                footer={<GradeStack counts={c.itemsByGrade} />}
              />
            );
          })}
        </CardGrid>
      )}
    </>
  );
}
