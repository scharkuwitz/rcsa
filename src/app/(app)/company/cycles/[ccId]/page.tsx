import { RefreshOnReturn } from "@/components/refresh-on-return";
import { loadRegisterPage } from "@/components/register/load-register";
import { RegisterScreen } from "@/components/register/register-screen";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/server/auth";

export const metadata = { title: `${mn.register.title} | ${mn.appName}` };

export default async function CompanyRegisterPage({ params }: PageProps<"/company/cycles/[ccId]">) {
  const user = await requirePageUser("risk_manager");
  const { register, companyStatus, sections } = await loadRegisterPage(user, (await params).ccId);
  return (
    <>
      <RefreshOnReturn />
      <RegisterScreen
        initial={register}
        mode="company"
        companyStatus={companyStatus}
        sections={sections}
        backHref="/company/cycles"
        backLabel={mn.register.back}
      />
    </>
  );
}
