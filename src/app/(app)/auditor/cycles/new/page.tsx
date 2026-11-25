import Link from "next/link";
import { CycleInfoForm } from "@/components/cycles/cycle-info-form";
import { ulaanbaatarDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { requirePageUser } from "@/server/auth";

export const metadata = { title: `${mn.cycles.createTitle} | ${mn.appName}` };

export default async function NewCyclePage() {
  await requirePageUser("group_auditor");
  const today = ulaanbaatarDate();
  const year = Number(today.slice(0, 4));
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Link href="/auditor/cycles" className="text-sm text-neutral-600 hover:underline">
        ← {mn.cycles.back}
      </Link>
      <h1 className="text-xl font-semibold">{mn.cycles.createTitle}</h1>
      <CycleInfoForm
        mode="create"
        initial={{
          year,
          title: `${year} оны эрсдэлийн үнэлгээ`,
          startDate: today,
          dueDate: ulaanbaatarDate(30),
          topMin: 5,
          note: null,
        }}
      />
    </div>
  );
}
