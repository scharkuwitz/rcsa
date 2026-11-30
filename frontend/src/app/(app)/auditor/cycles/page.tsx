import Link from "next/link";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { StatusChip } from "@/components/status-chip";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups, requirePageUser } from "@/lib/api";
import type { CycleListItem } from "@/lib/types";

export const metadata = { title: `${mn.cycles.title} | ${mn.appName}` };

export default async function CyclesPage() {
  await requirePageUser("group_auditor");
  const [{ cycles }, lookups] = await Promise.all([
    apiGet<{ cycles: CycleListItem[] }>("/api/cycles"),
    getLookups(),
  ]);
  const { cycle_status: cycleStatus, cycle_company_status: companyStatus } = lookups;
  const companyOrder = Object.keys(companyStatus);

  return (
    <div className="flex flex-col gap-4">
      <RefreshOnReturn />
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{mn.cycles.title}</h1>
        <Link
          href="/auditor/cycles/new"
          className="rounded bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700"
        >
          + {mn.cycles.create}
        </Link>
      </div>
      {cycles.length === 0 ? (
        <p className="text-neutral-600">{mn.cycles.empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm" data-testid="cycle-list">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2">{mn.cycles.year}</th>
                <th className="px-3 py-2">{mn.cycles.titleField}</th>
                <th className="px-3 py-2">{mn.cycles.status}</th>
                <th className="px-3 py-2">
                  {mn.cycles.startDate} – {mn.cycles.dueDate}
                </th>
                <th className="px-3 py-2">{mn.cycles.companies}</th>
                <th className="px-3 py-2">{mn.cycles.sentAt}</th>
              </tr>
            </thead>
            <tbody>
              {cycles.map((c) => (
                <tr key={c.id} className="border-t border-neutral-100 align-top">
                  <td className="px-3 py-2">{c.year}</td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/auditor/cycles/${c.id}`}
                      className="font-medium text-blue-800 hover:underline"
                    >
                      {c.title}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <StatusChip lookup={cycleStatus[c.status]} code={c.status} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {c.startDate} – {c.dueDate}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <span className="mr-1 text-neutral-600">{c.companyCount}:</span>
                      {companyOrder
                        .filter((s) => c.companiesByStatus[s])
                        .map((s) => (
                          <StatusChip
                            key={s}
                            lookup={companyStatus[s]}
                            code={s}
                            count={c.companiesByStatus[s]}
                          />
                        ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(c.sentAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
