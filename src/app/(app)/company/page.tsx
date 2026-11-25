import { CompanyCycles } from "@/components/register/company-cycles";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/server/auth";

export default async function CompanyHome() {
  const user = await requirePageUser("risk_manager");
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{mn.nav.companyHome}</h1>
      <CompanyCycles user={user} />
    </div>
  );
}
