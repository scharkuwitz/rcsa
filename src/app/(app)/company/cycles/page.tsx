import { CompanyCycles } from "@/components/register/company-cycles";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/server/auth";

export const metadata = { title: `${mn.register.cycles} | ${mn.appName}` };

export default async function CompanyCyclesPage() {
  const user = await requirePageUser("risk_manager");
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{mn.register.cycles}</h1>
      <CompanyCycles user={user} />
    </div>
  );
}
