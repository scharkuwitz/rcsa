import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups } from "@/lib/api";
import type { CompanyCycleCard } from "@/lib/types";
import { RefreshOnReturn } from "../refresh-on-return";
import { StatusChip } from "../status-chip";
import { NewBadge, OverdueBadge } from "./badges";

/** The risk manager's cycles: one card per register of a published cycle, newest first. */
export async function CompanyCycles() {
  const [{ registers: cards }, lookups] = await Promise.all([
    apiGet<{ registers: CompanyCycleCard[] }>("/api/cycle-companies"),
    getLookups(),
  ]);
  const statuses = lookups.cycle_company_status;
  if (cards.length === 0) return <p className="text-neutral-600">{mn.register.empty}</p>;
  return (
    <>
      <RefreshOnReturn />
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="company-cycles">
        {cards.map((c) => {
          const lookup = statuses[c.status];
          return (
            <li key={c.id}>
              <Link
                href={`/company/cycles/${c.id}`}
                className="flex h-full flex-col gap-2 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm hover:border-neutral-400"
                data-register={c.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{c.cycleTitle}</span>
                  {c.status === "open" && <NewBadge />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip lookup={lookup} code={c.status} />
                  {c.overdue && <OverdueBadge />}
                </div>
                {lookup?.description && (
                  <p className="text-sm text-neutral-600">{lookup.description}</p>
                )}
                <dl className="mt-auto grid grid-cols-2 gap-1 text-sm text-neutral-700">
                  <dt>{mn.register.dueDate}</dt>
                  <dd>{c.dueDate}</dd>
                  <dt>{mn.register.title}</dt>
                  <dd>{mn.register.itemCount(c.itemCount)}</dd>
                  <dt>ТОП</dt>
                  <dd data-testid="card-top">{mn.register.topCount(c.topCount, c.topMin)}</dd>
                  {c.submittedAt && (
                    <>
                      <dt>{mn.register.submittedAt}</dt>
                      <dd>{formatDateTime(c.submittedAt)}</dd>
                    </>
                  )}
                </dl>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
