import Link from "next/link";
import { mn } from "@/lib/i18n/mn";
import { homePathFor, type RoleCode } from "@/lib/session";
import { requirePageUser } from "@/server/auth";
import { LogoutButton } from "./logout-button";

/**
 * Header with the user menu around an authenticated page. Reads the cookie, so wrap it in Suspense.
 * `role` is the role the area belongs to; it is checked against the user as stored in the database,
 * so a role change or deactivation applies without waiting for the token to expire.
 */
export async function AppShell({ role, children }: { role: RoleCode; children: React.ReactNode }) {
  const user = await requirePageUser(role);
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-3">
        <nav className="flex items-center gap-6 text-sm" aria-label={mn.appName}>
          <Link href={homePathFor(user.role)} className="text-base font-bold">
            {mn.appName}
          </Link>
          {user.role === "group_auditor" && (
            <Link href="/auditor/cycles" className="text-neutral-700 hover:text-neutral-950">
              {mn.nav.cycles}
            </Link>
          )}
          {user.role === "risk_manager" && (
            <Link href="/company/cycles" className="text-neutral-700 hover:text-neutral-950">
              {mn.nav.cycles}
            </Link>
          )}
        </nav>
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
