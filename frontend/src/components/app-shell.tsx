import { mn } from "@/lib/i18n/mn";
import type { RoleCode } from "@/lib/types";
import { getMe, requirePageUser } from "@/lib/api";
import { LogoutButton } from "./logout-button";
import { Crumbs, NavItems } from "./nav";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/**
 * The application frame: navy sidebar (brand, risk-management menu, user), top bar with the
 * breadcrumb, and the scrolling page. Reads the cookie, so wrap it in Suspense.
 * `role` is the role the area belongs to (omit it for pages every role may open); it is checked
 * against the user as stored in the database, so a role change applies without waiting for the
 * token to expire.
 */
export async function AppShell({ role, children }: { role?: RoleCode; children: React.ReactNode }) {
  const user = role ? await requirePageUser(role) : await getMe();
  const where = user.role === "group_auditor" ? mn.roles.group_auditor : mn.roles.risk_manager;
  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="hidden w-60 shrink-0 flex-col bg-nav px-2.5 md:flex">
        <div className="mb-2.5 flex items-center gap-3 border-b border-white/10 px-2 pt-5 pb-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#6080d8] to-[#4568bf] text-[19px] font-bold text-white">
            М
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] leading-tight font-semibold text-white">{mn.brand}</div>
            <div className="mt-0.5 truncate text-[10px] text-white/55">{mn.brandSub}</div>
          </div>
        </div>
        <nav aria-label={mn.nav.section}>
          <div className="nav-cap">{mn.nav.section}</div>
          <NavItems role={user.role} />
        </nav>
        <div
          className="mt-auto flex items-center gap-2.5 border-t border-white/10 px-2 pt-3.5 pb-4"
          data-testid="user-menu"
        >
          <div className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[#e4ebfb] text-xs font-semibold text-[#3a5aaa]">
            {initials(user.fullName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">{user.fullName}</div>
            <div className="truncate text-[11px] text-white/55">{where}</div>
          </div>
          <LogoutButton onNav />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-card px-4 md:px-7">
          <Crumbs role={user.role} />
          <div className="ml-auto flex items-center gap-2 text-xs text-ink-3 md:hidden">
            <span className="truncate">{user.fullName}</span>
            <LogoutButton />
          </div>
        </header>
        <nav
          aria-label={mn.nav.menu}
          className="flex shrink-0 overflow-x-auto bg-nav px-2.5 py-1.5 md:hidden"
        >
          <NavItems role={user.role} horizontal />
        </nav>
        <main className="flex-1 overflow-y-auto px-4 py-5 md:px-[30px] md:py-[26px]">
          <div className="flex flex-col gap-4">{children}</div>
        </main>
      </div>
    </div>
  );
}
