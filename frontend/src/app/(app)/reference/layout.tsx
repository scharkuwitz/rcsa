import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

/** Shared by both roles: the shell only requires a signed-in user. */
export default function ReferenceLayout({ children }: LayoutProps<"/reference">) {
  return (
    <Suspense fallback={null}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
