import { CompanyCycles } from "@/components/register/company-cycles";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/lib/api";

export const metadata = { title: `${mn.nav.myRegisters} | ${mn.appName}` };

export default async function CompanyHome() {
  await requirePageUser("risk_manager");
  return <CompanyCycles scope="active" />;
}
