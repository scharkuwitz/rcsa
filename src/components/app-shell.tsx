import { redirect } from "next/navigation";
import { mn } from "@/lib/i18n/mn";
import { homePathFor, type RoleCode } from "@/lib/session";
import { getCurrentUser } from "@/server/auth";
import { LogoutButton } from "./logout-button";

/**
 * Header with the user menu around an authenticated page. Reads the cookie, so wrap it in Suspense.
 * `role` is the role the area belongs to; it is checked against the user as stored in the database,
 * so a role change or deactivation applies without waiting for the token to expire.
 */
export async function AppShell({ role, children }: { role: RoleCode; children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?expired=1");
  if (user.role !== role) redirect(homePathFor(user.role));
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
