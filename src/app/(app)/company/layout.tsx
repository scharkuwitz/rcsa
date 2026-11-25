import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

export default function CompanyLayout({ children }: LayoutProps<"/company">) {
  return (
    <Suspense fallback={null}>
      <AppShell role="risk_manager">{children}</AppShell>
    </Suspense>
  );
}
