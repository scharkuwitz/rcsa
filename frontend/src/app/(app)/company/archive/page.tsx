import { CompanyCycles } from "@/components/register/company-cycles";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/lib/api";

export const metadata = { title: `${mn.archive.title} | ${mn.appName}` };

export default async function CompanyArchive() {
  await requirePageUser("risk_manager");
  return <CompanyCycles scope="archive" />;
}
