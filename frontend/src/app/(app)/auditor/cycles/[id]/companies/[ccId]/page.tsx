import { notFound } from "next/navigation";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { loadRegisterPage } from "@/components/register/load-register";
import { RegisterScreen } from "@/components/register/register-screen";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/lib/api";

export const metadata = { title: `${mn.register.title} | ${mn.appName}` };

/** The auditor's live, read-only view of one company's register. */
export default async function AuditorRegisterPage({
  params,
}: PageProps<"/auditor/cycles/[id]/companies/[ccId]">) {
  await requirePageUser("group_auditor");
  const { id, ccId } = await params;
  const { register, companyStatus, sections } = await loadRegisterPage(ccId);
  if (register.cycle.id !== id) notFound();
  return (
    <>
      <RefreshOnReturn />
      <RegisterScreen
        initial={register}
        mode="auditor"
        companyStatus={companyStatus}
        sections={sections}
        backHref={`/auditor/cycles/${id}`}
        backLabel={mn.register.backToCycle}
      />
    </>
  );
}
