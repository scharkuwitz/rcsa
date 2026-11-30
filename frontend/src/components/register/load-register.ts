import "server-only";
import { notFound } from "next/navigation";
import { apiGet, getLookups } from "@/lib/api";
import type { RegisterData } from "@/lib/types";

/** A register page's data; an unknown, unpublished or foreign register is a 404 page. */
export async function loadRegisterPage(ccId: string) {
  if (!/^[\w-]{1,64}$/.test(ccId)) notFound();
  const [{ register }, lookups] = await Promise.all([
    apiGet<{ register: RegisterData }>(`/api/cycle-companies/${ccId}`),
    getLookups(),
  ]);
  return {
    register,
    companyStatus: lookups.cycle_company_status,
    sections: lookups.column_section,
  };
}
