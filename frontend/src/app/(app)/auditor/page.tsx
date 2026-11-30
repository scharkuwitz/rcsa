import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard/dashboard";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getLookups, requirePageUser } from "@/lib/api";
import type { CycleListItem, DashboardData } from "@/lib/types";

export const metadata = { title: `${mn.dashboard.title} | ${mn.appName}` };

/**
 * The auditor's home: the dashboard of one published cycle (`?cycle=<id>`; by default the open
 * cycle of the latest year, else the latest closed one).
 */
export default async function AuditorHome({ searchParams }: PageProps<"/auditor">) {
  await requirePageUser("group_auditor");
  const wanted = (await searchParams).cycle;
  const [{ cycles }, lookups] = await Promise.all([
    apiGet<{ cycles: CycleListItem[] }>("/api/cycles"),
    getLookups(),
  ]);
  const published = cycles.filter((c) => c.status !== "draft");
  if (wanted !== undefined && !published.some((c) => c.id === wanted)) notFound();
  if (published.length === 0) {
    return (
      <>
        <RefreshOnReturn />
        <div className="page-head">
          <h1>{mn.dashboard.title}</h1>
        </div>
        <div className="card empty flex flex-col items-center gap-3">
          <p>{mn.dashboard.noCycles}</p>
          <Link href="/auditor/cycles" className="btn btn-pri">
            <CalendarDays aria-hidden className="h-4 w-4" />
            {mn.dashboard.toCycles}
          </Link>
        </div>
      </>
    );
  }
  const chosen =
    published.find((c) => c.id === wanted) ??
    published.find((c) => c.status === "open") ??
    published[0];
  const data = await apiGet<DashboardData>(`/api/cycles/${chosen.id}/dashboard`);
  return (
    <>
      <RefreshOnReturn />
      <Dashboard
        key={chosen.id}
        data={data}
        cycles={published.map(({ id, year, title, status }) => ({ id, year, title, status }))}
        companyStatus={lookups.cycle_company_status}
      />
    </>
  );
}
