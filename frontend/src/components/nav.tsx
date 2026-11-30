"use client";

import {
  Archive,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Inbox,
  LayoutDashboard,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { mn } from "@/lib/i18n/mn";
import type { RoleCode } from "@/lib/types";

interface NavEntry {
  href: string;
  label: string;
  icon: typeof Inbox;
  /** Whether the current path belongs to this entry. */
  match: (path: string) => boolean;
}

const NAV: Record<RoleCode, NavEntry[]> = {
  group_auditor: [
    {
      href: "/auditor",
      label: mn.nav.dashboard,
      icon: LayoutDashboard,
      match: (p) => p === "/auditor",
    },
    {
      href: "/auditor/cycles",
      label: mn.nav.cycles,
      icon: CalendarDays,
      match: (p) => p.startsWith("/auditor/cycles"),
    },
    {
      href: "/auditor/archive",
      label: mn.nav.archive,
      icon: Archive,
      match: (p) => p.startsWith("/auditor/archive"),
    },
    {
      href: "/reference",
      label: mn.nav.reference,
      icon: BookOpen,
      match: (p) => p === "/reference",
    },
  ],
  risk_manager: [
    {
      href: "/company",
      label: mn.nav.myRegisters,
      icon: Inbox,
      match: (p) => p === "/company" || p.startsWith("/company/cycles"),
    },
    {
      href: "/company/archive",
      label: mn.nav.archive,
      icon: Archive,
      match: (p) => p.startsWith("/company/archive"),
    },
    {
      href: "/reference",
      label: mn.nav.reference,
      icon: BookOpen,
      match: (p) => p === "/reference",
    },
  ],
};

/** The risk-management menu of the user's role; the entry of the current page is marked. */
export function NavItems({ role, horizontal }: { role: RoleCode; horizontal?: boolean }) {
  const path = usePathname();
  return (
    <ul className={horizontal ? "flex gap-1" : "flex flex-col gap-0.5"}>
      {NAV[role].map(({ href, label, icon: Icon, match }) => (
        <li key={href}>
          <Link href={href} className="nav-item" aria-current={match(path) ? "page" : undefined}>
            <Icon aria-hidden className="h-4 w-4 shrink-0 opacity-85" />
            <span>{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Эрсдэлийн удирдлага › <current page>" in the top bar. */
export function Crumbs({ role }: { role: RoleCode }) {
  const path = usePathname();
  const here = NAV[role].find((e) => e.match(path));
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-3">
      <span className="hidden truncate sm:inline">{mn.nav.section}</span>
      {here && (
        <>
          <ChevronRight aria-hidden className="hidden h-3.5 w-3.5 shrink-0 opacity-50 sm:block" />
          <span className="truncate font-semibold text-ink">{here.label}</span>
        </>
      )}
    </div>
  );
}
