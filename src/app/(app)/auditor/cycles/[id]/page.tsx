import { notFound } from "next/navigation";
import { CycleWizard } from "@/components/cycles/cycle-wizard";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/server/auth";
import {
  getCycle,
  getLookups,
  listActiveAuditors,
  listActiveCompanies,
  type CycleDetail,
} from "@/server/cycles";
import { HttpError } from "@/server/guards";

export const metadata = { title: `${mn.cycles.title} | ${mn.appName}` };

export default async function CyclePage({ params }: PageProps<"/auditor/cycles/[id]">) {
  await requirePageUser("group_auditor");
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) notFound();
  let cycle: CycleDetail;
  try {
    cycle = await getCycle(id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const [companies, auditors, cycleStatus, companyStatus, sections] = await Promise.all([
    listActiveCompanies(),
    listActiveAuditors(),
    getLookups("cycle_status"),
    getLookups("cycle_company_status"),
    getLookups("column_section"),
  ]);
  return (
    <CycleWizard
      initial={cycle}
      companies={companies}
      auditors={auditors}
      cycleStatus={cycleStatus}
      companyStatus={companyStatus}
      sections={sections}
    />
  );
}
