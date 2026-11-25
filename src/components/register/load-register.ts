import "server-only";
import { notFound } from "next/navigation";
import type { AuthUser } from "@/server/guards";
import { HttpError } from "@/server/guards";
import { getRegister, type RegisterData } from "@/server/cycleCompanies";
import { getLookups } from "@/server/cycles";

/** A register page's data; an unknown, unpublished or foreign register is a 404 page. */
export async function loadRegisterPage(user: AuthUser, ccId: string) {
  if (!/^[\w-]{1,64}$/.test(ccId)) notFound();
  let register: RegisterData;
  try {
    register = await getRegister(user, ccId);
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const [companyStatus, sections] = await Promise.all([
    getLookups("cycle_company_status"),
    getLookups("column_section"),
  ]);
  return { register, companyStatus, sections };
}
