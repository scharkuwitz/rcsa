import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

export default function AuditorLayout({ children }: LayoutProps<"/auditor">) {
  return (
    <Suspense fallback={null}>
      <AppShell role="group_auditor">{children}</AppShell>
    </Suspense>
  );
}
