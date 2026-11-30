import Link from "next/link";
import { mn } from "@/lib/i18n/mn";

export default function AuditorHome() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{mn.nav.auditorHome}</h1>
      <Link
        href="/auditor/cycles"
        className="w-fit rounded-lg border border-neutral-200 bg-white px-5 py-4 shadow-sm hover:border-neutral-400"
      >
        {mn.nav.cycles} →
      </Link>
    </div>
  );
}
