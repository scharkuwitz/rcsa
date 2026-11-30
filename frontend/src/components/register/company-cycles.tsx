import { formatDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups } from "@/lib/api";
import type { CompanyCycleCard } from "@/lib/types";
import { CardGrid, CycleCard } from "../cycle-card";
import { RefreshOnReturn } from "../refresh-on-return";
import { StatusChip } from "../status-chip";
import { NewBadge, OverdueBadge } from "./badges";

/**
 * The risk manager's registers, newest first: those of open cycles ("active") or of closed ones
 * ("archive"), one card each.
 */
export async function CompanyCycles({ scope }: { scope: "active" | "archive" }) {
  const [{ registers }, lookups] = await Promise.all([
    apiGet<{ registers: CompanyCycleCard[] }>("/api/cycle-companies"),
    getLookups(),
  ]);
  const statuses = lookups.cycle_company_status;
  const cards = registers.filter((c) =>
    scope === "archive" ? c.cycleStatus === "closed" : c.cycleStatus !== "closed",
  );
  const company = registers[0]?.companyName;
  const t = mn.register;
  return (
    <>
      <RefreshOnReturn />
      <div className="page-head">
        <div>
          <h1>{scope === "archive" ? mn.archive.title : mn.nav.myRegisters}</h1>
          <p>{scope === "archive" ? mn.archive.companySub : company ? t.sub(company) : null}</p>
        </div>
      </div>
      {scope === "active" && <div className="sec-t">{t.active}</div>}
      {cards.length === 0 ? (
        <div className="card empty">{scope === "archive" ? mn.archive.empty : t.empty}</div>
      ) : (
        <CardGrid data-testid="company-cycles">
          {cards.map((c) => {
            const closed = c.cycleStatus === "closed";
            return (
              <CycleCard
                key={c.id}
                href={`/company/cycles/${c.id}`}
                data-register={c.id}
                year={c.year}
                title={c.cycleTitle}
                badges={
                  <>
                    {c.status === "open" && <NewBadge />}
                    <StatusChip lookup={statuses[c.status]} code={c.status} />
                    {c.overdue && !closed && <OverdueBadge />}
                  </>
                }
                meta={[
                  [
                    t.dueDate,
                    <span key="d" className="font-mono">
                      {c.dueDate}
                    </span>,
                  ],
                  [
                    t.title,
                    <span key="n">
                      {t.itemCount(c.itemCount)} ·{" "}
                      <span data-testid="card-top">{t.topCount(c.topCount, c.topMin)}</span>
                    </span>,
                  ],
                  [t.sender, t.senderName],
                ]}
                footer={
                  <>
                    <span className="text-ink-3">
                      {closed ? t.cta.sent : (t.cta[c.status] ?? "")}
                    </span>
                    {c.submittedAt && (
                      <span className="font-mono text-ink-3" title={t.submittedAt}>
                        {formatDate(c.submittedAt)}
                      </span>
                    )}
                  </>
                }
              />
            );
          })}
        </CardGrid>
      )}
    </>
  );
}
