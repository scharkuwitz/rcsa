"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { mn } from "@/lib/i18n/mn";

export function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState(false);

  async function logout() {
    setError(false);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setError(true); // still signed in: stay on the page and let the user retry
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {error && (
        <span role="alert" className="text-red-700">
          {mn.nav.logoutFailed}
        </span>
      )}
      <button onClick={logout} className="rounded border border-neutral-300 px-3 py-1 text-sm">
        {mn.nav.logout}
      </button>
    </>
  );
}
