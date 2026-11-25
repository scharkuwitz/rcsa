"use client";

import { useRouter } from "next/navigation";
import { mn } from "@/lib/i18n/mn";

export function LogoutButton() {
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <button onClick={logout} className="rounded border border-neutral-300 px-3 py-1 text-sm">
      {mn.nav.logout}
    </button>
  );
}
