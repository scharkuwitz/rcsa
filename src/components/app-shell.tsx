import { redirect } from "next/navigation";
import { mn } from "@/lib/i18n/mn";
import { getCurrentUser } from "@/server/auth";
import { LogoutButton } from "./logout-button";

/** Header with the user menu, around an authenticated page. Reads the cookie, so wrap in Suspense. */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-neutral-200 px-6 py-3">
        <strong>{mn.appName}</strong>
        <div className="flex items-center gap-4 text-sm" data-testid="user-menu">
          <span>
            {user.fullName} · {mn.roles[user.role]}
          </span>
          <LogoutButton />
        </div>
      </header>
      <div className="p-6">{children}</div>
    </div>
  );
}
