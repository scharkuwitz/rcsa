import { redirect } from "next/navigation";

/** The register list moved to /company; keep old links working. */
export default function CompanyCyclesMoved(): never {
  redirect("/company");
}
