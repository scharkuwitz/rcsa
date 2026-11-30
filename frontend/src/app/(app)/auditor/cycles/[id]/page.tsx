import { notFound } from "next/navigation";
import { CycleWizard } from "@/components/cycles/cycle-wizard";
import { apiGet, getLookups, requirePageUser } from "@/lib/api";
import { mn } from "@/lib/i18n/mn";
import type { CompanyOption, CycleDetail } from "@/lib/types";

export const metadata = { title: `${mn.cycles.title} | ${mn.appName}` };

export default async function CyclePage({ params }: PageProps<"/auditor/cycles/[id]">) {
  await requirePageUser("group_auditor");
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) notFound();
  const [{ cycle }, { companies }, lookups] = await Promise.all([
    apiGet<{ cycle: CycleDetail }>(`/api/cycles/${id}`),
    apiGet<{ companies: CompanyOption[] }>("/api/auditor/companies"),
    getLookups(),
  ]);
  return (
    <CycleWizard
      initial={cycle}
      companies={companies}
      cycleStatus={lookups.cycle_status}
      companyStatus={lookups.cycle_company_status}
      sections={lookups.column_section}
    />
  );
}
