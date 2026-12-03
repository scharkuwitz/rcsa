import { ReferenceScreen } from "@/components/reference/reference-screen";
import { mn } from "@/lib/i18n/mn";
import { apiGet, getMe } from "@/lib/api";
import type { ReferenceData } from "@/lib/types";

export const metadata = { title: `${mn.reference.title} | ${mn.appName}` };

/** The current reference version; auditors can edit it (each save is a new version). */
export default async function ReferencePage() {
  const [{ reference }, user] = await Promise.all([
    apiGet<{ reference: ReferenceData }>("/api/reference"),
    getMe(),
  ]);
  return (
    <ReferenceScreen
      key={reference.id}
      initial={reference}
      canEdit={user.role === "group_auditor"}
    />
  );
}
